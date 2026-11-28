import json
import logging

import pytest

from meridian_worker import handlers
from meridian_worker.log import JsonFormatter, fields, redact
from meridian_worker.queue import MAX_BACKOFF_S, backoff_seconds


def test_backoff_grows_and_caps() -> None:
    assert [backoff_seconds(a) for a in (1, 2, 3)] == [2, 4, 8]
    assert backoff_seconds(30) == MAX_BACKOFF_S


def test_echo_handler() -> None:
    assert handlers.get("echo")({"a": 1}) == {"echo": {"a": 1}}


def test_unknown_job_type_raises() -> None:
    with pytest.raises(handlers.UnknownJobType):
        handlers.get("nope")


def test_redaction_nested() -> None:
    out = redact(
        {"wardId": "w1", "report": {"location": {"lat": 6.5}, "items": [{"phone": "080"}]}}
    )
    assert out == {
        "wardId": "w1",
        "report": {"location": "[redacted]", "items": [{"phone": "[redacted]"}]},
    }


def test_formatter_redacts_fields() -> None:
    record = logging.LogRecord("meridian", logging.INFO, __file__, 1, "hello", None, None)
    record.__dict__.update(fields(nin="12345678901", jobId="j1"))
    line = json.loads(JsonFormatter().format(record))
    assert line["nin"] == "[redacted]"
    assert line["jobId"] == "j1"
