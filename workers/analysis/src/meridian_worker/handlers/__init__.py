"""Job handlers, keyed by job type. Add a handler here and a test in tests/."""

from collections.abc import Callable
from typing import Any

Handler = Callable[[dict[str, Any]], dict[str, Any]]


def echo(payload: dict[str, Any]) -> dict[str, Any]:
    """Smoke-test job: returns its payload. Proves API -> jobs table -> worker -> result."""
    return {"echo": payload}


HANDLERS: dict[str, Handler] = {
    "echo": echo,
}


class UnknownJobType(Exception):
    pass


def get(job_type: str) -> Handler:
    try:
        return HANDLERS[job_type]
    except KeyError:
        raise UnknownJobType(job_type) from None
