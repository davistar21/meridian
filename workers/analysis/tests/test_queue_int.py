"""Integration tests against the test database. Requires the web app's migrations to have run
(`pnpm test:int` does this), e.g. in CI or after running the web integration tests locally."""

import hashlib
import os
import uuid
from collections.abc import Iterator
from typing import Any

import psycopg
import pytest
from psycopg.types.json import Jsonb

from meridian_worker import config, handlers, queue
from meridian_worker.handlers.verify_media import verify_media
from meridian_worker.main import run_once
from meridian_worker.report_writer import PostgresReportWriter, ReportNotClustered

pytestmark = pytest.mark.integration

URL = os.environ.get(
    "TEST_DATABASE_URL", "postgres://meridian:meridian@localhost:54321/meridian_test"
)


@pytest.fixture
def conn() -> Iterator[psycopg.Connection[Any]]:
    with psycopg.connect(URL) as c:
        c.execute("DELETE FROM jobs")
        c.commit()
        yield c
        c.execute("DELETE FROM jobs")
        c.commit()


def enqueue(c: psycopg.Connection[Any], job_type: str, payload: dict[str, Any]) -> str:
    row = c.execute(
        "INSERT INTO jobs (type, payload) VALUES (%s, %s) RETURNING id::text",
        (job_type, Jsonb(payload)),
    ).fetchone()
    c.commit()
    assert row is not None
    return row[0]


CFG = config.Config(URL, 0.0, "INFO", "test", 10)


def test_runs_a_job_to_done(conn: psycopg.Connection[Any]) -> None:
    job_id = enqueue(conn, "echo", {"hello": "world"})
    assert run_once(conn, CFG) is True
    row = conn.execute("SELECT status, result FROM jobs WHERE id = %s", (job_id,)).fetchone()
    assert row == ("done", {"echo": {"hello": "world"}})


def test_unknown_type_is_retried_with_backoff(conn: psycopg.Connection[Any]) -> None:
    job_id = enqueue(conn, "does_not_exist", {})
    run_once(conn, CFG)
    row = conn.execute(
        "SELECT status, attempts, last_error, run_after > now() FROM jobs WHERE id = %s", (job_id,)
    ).fetchone()
    assert row is not None
    assert row[0] == "queued"
    assert row[1] == 1
    assert "UnknownJobType" in row[2]
    assert row[3] is True


def test_no_job_returns_false(conn: psycopg.Connection[Any]) -> None:
    assert queue.claim(conn) is None
    assert run_once(conn, CFG) is False


class _HelloReader:
    def iter_blob(self, blob_key: str) -> Iterator[bytes]:
        yield b"hello"


def test_verify_media_job_completes(
    conn: psycopg.Connection[Any], monkeypatch: pytest.MonkeyPatch
) -> None:
    digest = hashlib.sha256(b"hello").hexdigest()
    payload = {
        "media": {"blobKey": "media-key", "sha256": digest, "byteLength": 5},
        "chunks": [{"index": 0, "byteLength": 5, "mediaSha256": digest}],
    }
    job_id = enqueue(conn, "verify_media", payload)

    def run_with_fake(p: dict[str, Any]) -> dict[str, Any]:
        return verify_media(p, _HelloReader())

    monkeypatch.setitem(handlers.HANDLERS, "verify_media", run_with_fake)
    assert run_once(conn, CFG) is True

    row = conn.execute("SELECT status, result FROM jobs WHERE id = %s", (job_id,)).fetchone()
    assert row is not None
    assert row[0] == "done"
    assert row[1]["ok"] is True
    assert row[1]["chunksVerified"] == 1


def _insert_report(conn: psycopg.Connection[Any]) -> tuple[str, str]:
    ward = conn.execute("SELECT id::text FROM wards LIMIT 1").fetchone()
    if ward is None:
        pytest.skip("test database has no wards")
    incident = conn.execute(
        """
        INSERT INTO incidents (type, ward_id, first_report_at, last_report_at)
        VALUES ('other', %s, now(), now())
        RETURNING id::text
        """,
        (ward[0],),
    ).fetchone()
    assert incident is not None
    report = conn.execute(
        """
        INSERT INTO incident_reports
          (report_id, incident_id, pseudonym_hash, device_thumbprint,
           captured_at, ward_id, status, capture_type)
        VALUES (gen_random_uuid(), %s, 'test-pseudonym-hash', 'test-thumbprint',
                now(), %s, 'verified', 'photo')
        RETURNING report_id::text
        """,
        (incident[0], ward[0]),
    ).fetchone()
    assert report is not None
    conn.commit()
    return report[0], incident[0]


def test_report_writer_updates_liveness_and_classifier(conn: psycopg.Connection[Any]) -> None:
    report_id, incident_id = _insert_report(conn)
    liveness = {
        "verdict": "pass",
        "signals": [
            {
                "name": "context",
                "verdict": "pass",
                "score": 1.0,
                "detail": "inside the ward",
            }
        ],
    }
    classifier = {
        "provider": "mock",
        "type": "other",
        "confidence": 0.2,
        "reason": "no signal",
    }

    try:
        assert PostgresReportWriter(URL).write(report_id, liveness, classifier) is True
        row = conn.execute(
            "SELECT liveness, classifier, status FROM incident_reports WHERE report_id = %s",
            (report_id,),
        ).fetchone()
        assert row is not None
        assert row[0] == liveness
        assert row[1] == classifier
        assert row[2] == "analysed"
    finally:
        conn.execute("DELETE FROM incidents WHERE id = %s", (incident_id,))
        conn.commit()


def test_report_writer_raises_when_the_report_is_not_clustered(
    conn: psycopg.Connection[Any],
) -> None:
    with pytest.raises(ReportNotClustered):
        PostgresReportWriter(URL).write(
            str(uuid.uuid4()),
            {"verdict": "inconclusive", "signals": []},
            {"provider": "mock", "type": "other", "confidence": 0.2, "reason": "no signal"},
        )
