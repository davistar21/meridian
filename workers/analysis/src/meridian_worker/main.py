"""Worker loop: claim a job, run its handler, record the result. Stops cleanly on SIGTERM/SIGINT."""

import logging
import signal
import time
from types import FrameType

import psycopg

from . import config, handlers, queue
from .log import fields, setup

_stopping = False


def _stop(_signum: int, _frame: FrameType | None) -> None:
    global _stopping
    _stopping = True


def run_once(conn: psycopg.Connection[object], cfg: config.Config) -> bool:
    """Process at most one job. Returns True if a job was processed."""
    log = logging.getLogger("meridian")
    job = queue.claim(conn, cfg.stale_lock_minutes)
    if job is None:
        return False
    started = time.perf_counter()
    try:
        result = handlers.get(job.type)(job.payload)
    except Exception as err:
        queue.fail(conn, job, f"{type(err).__name__}: {err}")
        log.exception("job failed", extra=fields(jobId=job.id, type=job.type, attempt=job.attempts))
        return True
    queue.complete(conn, job, result)
    ms = round((time.perf_counter() - started) * 1000)
    log.info("job done", extra=fields(jobId=job.id, type=job.type, ms=ms))
    return True


def main() -> None:
    cfg = config.load()
    log = setup(cfg.log_level)
    signal.signal(signal.SIGTERM, _stop)
    signal.signal(signal.SIGINT, _stop)
    log.info(
        "worker started", extra=fields(workerId=cfg.worker_id, handlers=list(handlers.HANDLERS))
    )
    with psycopg.connect(cfg.database_url) as conn:
        while not _stopping:
            if not run_once(conn, cfg):
                time.sleep(cfg.poll_interval_s)
    log.info("worker stopped")


if __name__ == "__main__":
    main()
