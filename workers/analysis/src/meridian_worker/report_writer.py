"""Write analysis results back to the incidents read model.

The worker owns only the ``liveness`` and ``classifier`` columns. Noah's
reports table remains the evidence source of truth; ``incident_reports`` is the
read model created when a report is clustered, so a missing row means ingest has
not attached the report yet. That is transient and should be retried.
"""

from __future__ import annotations

import os
from typing import Any, Protocol

import psycopg
from psycopg.types.json import Jsonb


class ReportNotClustered(RuntimeError):
    """The report has no incident_reports row yet; ingest should retry later."""


class ReportWriter(Protocol):
    def write(
        self,
        report_id: str,
        liveness: dict[str, Any],
        classifier: dict[str, Any],
    ) -> bool:
        """Persist both results. Raises if the report is not attached yet."""
        ...


class PostgresReportWriter:
    def __init__(self, database_url: str) -> None:
        self._database_url = database_url

    def write(
        self,
        report_id: str,
        liveness: dict[str, Any],
        classifier: dict[str, Any],
    ) -> bool:
        with psycopg.connect(self._database_url) as conn:
            row = conn.execute(
                """
                UPDATE incident_reports
                SET liveness = %s, classifier = %s,
                    status = CASE WHEN status = 'rejected' THEN 'rejected' ELSE 'analysed' END
                WHERE report_id = %s
                RETURNING report_id
                """,
                (Jsonb(liveness), Jsonb(classifier), report_id),
            ).fetchone()
            if row is None:
                raise ReportNotClustered("report is not attached to an incident yet")
            conn.commit()
        return True


def from_env() -> ReportWriter:
    database_url = os.environ.get("DATABASE_URL")
    if not database_url:
        raise RuntimeError("DATABASE_URL is required for analyse_report")
    return PostgresReportWriter(database_url)
