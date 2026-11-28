"""JSON logging with the web app's redaction rule: identifying fields never reach a log."""

import json
import logging
import sys
from datetime import UTC, datetime
from typing import Any

REDACTED_KEYS = frozenset(
    {
        "name",
        "fullName",
        "phone",
        "nin",
        "email",
        "ip",
        "ipAddress",
        "userAgent",
        "lat",
        "lng",
        "location",
        "point",
        "pseudonym",
        "credential",
        "signature",
        "token",
        "code",
        "password",
        "authorization",
        "cookie",
        "identity",
    }
)


def redact(value: Any) -> Any:
    if isinstance(value, dict):
        return {
            k: "[redacted]" if k in REDACTED_KEYS else redact(v)
            for k, v in value.items()  # pyright: ignore[reportUnknownVariableType]
        }
    if isinstance(value, list):
        return [redact(v) for v in value]  # pyright: ignore[reportUnknownVariableType]
    return value


class JsonFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        entry: dict[str, Any] = {
            "time": datetime.now(UTC).isoformat(),
            "level": record.levelname.lower(),
            "service": "worker",
            "msg": record.getMessage(),
        }
        extra = getattr(record, "fields", None)
        if isinstance(extra, dict):
            entry.update(redact(extra))
        if record.exc_info:
            entry["err"] = self.formatException(record.exc_info)
        return json.dumps(entry, default=str)


def setup(level: str) -> logging.Logger:
    handler = logging.StreamHandler(sys.stdout)
    handler.setFormatter(JsonFormatter())
    logger = logging.getLogger("meridian")
    logger.handlers[:] = [handler]
    logger.setLevel(level)
    logger.propagate = False
    return logger


def fields(**kwargs: Any) -> dict[str, Any]:
    """Structured fields for a log call: log.info("msg", extra=fields(jobId=...))."""
    return {"fields": kwargs}
