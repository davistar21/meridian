"""Postgres job queue. The table is owned by the web app's Drizzle migrations (apps/web/drizzle)."""

from dataclasses import dataclass
from typing import Any

from psycopg import Connection
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb

MAX_BACKOFF_S = 300


@dataclass(frozen=True)
class Job:
    id: str
    type: str
    payload: dict[str, Any]
    attempts: int
    max_attempts: int


def backoff_seconds(attempts: int) -> int:
    """Exponential backoff after a failure: 2, 4, 8, ... capped at 5 minutes."""
    return min(2**attempts, MAX_BACKOFF_S)


CLAIM_SQL = """
UPDATE jobs SET status = 'running', locked_at = now(), attempts = attempts + 1, updated_at = now()
WHERE id = (
    SELECT id FROM jobs
    WHERE (status = 'queued' AND run_after <= now())
       OR (status = 'running' AND locked_at < now() - make_interval(mins => %(stale)s))
    ORDER BY run_after
    LIMIT 1
    FOR UPDATE SKIP LOCKED
)
RETURNING id::text, type, payload, attempts, max_attempts
"""


def claim(conn: Connection[Any], stale_lock_minutes: int = 10) -> Job | None:
    """Claim one due job (or one whose worker died), or return None. Commits."""
    with conn.cursor(row_factory=dict_row) as cur:
        cur.execute(CLAIM_SQL, {"stale": stale_lock_minutes})
        row = cur.fetchone()
    conn.commit()
    if row is None:
        return None
    return Job(
        id=row["id"],
        type=row["type"],
        payload=row["payload"],
        attempts=row["attempts"],
        max_attempts=row["max_attempts"],
    )


def complete(conn: Connection[Any], job: Job, result: dict[str, Any]) -> None:
    conn.execute(
        "UPDATE jobs SET status = 'done', result = %s, locked_at = NULL, last_error = NULL,"
        " updated_at = now() WHERE id = %s",
        (Jsonb(result), job.id),
    )
    conn.commit()


def fail(conn: Connection[Any], job: Job, error: str) -> None:
    """Retry with backoff, or mark failed once attempts are used up."""
    final = job.attempts >= job.max_attempts
    conn.execute(
        "UPDATE jobs SET status = %s, last_error = %s, locked_at = NULL,"
        " run_after = now() + make_interval(secs => %s), updated_at = now() WHERE id = %s",
        ("failed" if final else "queued", error[:2000], backoff_seconds(job.attempts), job.id),
    )
    conn.commit()
