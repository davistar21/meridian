"""Worker configuration, read from the environment and validated at start-up."""

import os
import socket
from dataclasses import dataclass


@dataclass(frozen=True)
class Config:
    database_url: str
    poll_interval_s: float
    log_level: str
    worker_id: str
    stale_lock_minutes: int


def load() -> Config:
    url = os.environ.get("DATABASE_URL")
    if not url:
        raise SystemExit("DATABASE_URL is required")
    return Config(
        database_url=url,
        poll_interval_s=float(os.environ.get("POLL_INTERVAL_S", "1.0")),
        log_level=os.environ.get("LOG_LEVEL", "INFO").upper(),
        worker_id=os.environ.get("WORKER_ID", socket.gethostname()),
        stale_lock_minutes=int(os.environ.get("STALE_LOCK_MINUTES", "10")),
    )
