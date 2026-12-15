"""deliver_webhook against the test database, with a fake sender."""

import hashlib
import hmac
import os
import uuid
from collections.abc import Iterator
from typing import Any

import psycopg
import pytest

from meridian_worker.handlers.deliver_webhook import (
    MAX_ATTEMPTS,
    DeliveryFailed,
    Response,
    deliver,
    sign,
)

pytestmark = pytest.mark.integration

URL = os.environ.get(
    "TEST_DATABASE_URL", "postgres://meridian:meridian@localhost:54321/meridian_test"
)
BODY = '{"event":"ping","data":{"message":"hello"}}'


@pytest.fixture
def conn() -> Iterator[psycopg.Connection[Any]]:
    with psycopg.connect(URL) as c:
        yield c
        c.execute("DELETE FROM webhooks WHERE name LIKE 'pytest %'")
        c.commit()


def make(c: psycopg.Connection[Any], active: bool = True) -> str:
    user = c.execute("SELECT id FROM users LIMIT 1").fetchone()
    assert user is not None
    hook = c.execute(
        "INSERT INTO webhooks (name, url, secret, events, active, created_by)"
        " VALUES (%s, 'https://example.test/hook', 'whsec_test', '{incident.reviewed}', %s, %s)"
        " RETURNING id",
        (f"pytest {uuid.uuid4()}", active, user[0]),
    ).fetchone()
    assert hook is not None
    row = c.execute(
        "INSERT INTO webhook_deliveries (webhook_id, event, body) VALUES (%s, 'ping', %s)"
        " RETURNING id::text",
        (hook[0], BODY),
    ).fetchone()
    c.commit()
    assert row is not None
    return str(row[0])


def status(c: psycopg.Connection[Any], delivery_id: str) -> tuple[Any, ...]:
    row = c.execute(
        "SELECT status, attempts, response_status, last_error FROM webhook_deliveries"
        " WHERE id = %s",
        (delivery_id,),
    ).fetchone()
    assert row is not None
    return tuple(row)


def test_signs_the_stored_body_and_marks_it_delivered(conn: psycopg.Connection[Any]) -> None:
    sent: list[tuple[str, bytes, dict[str, str]]] = []
    did = make(conn)

    def send(url: str, body: bytes, headers: dict[str, str]) -> Response:
        sent.append((url, body, headers))
        return Response(204)

    deliver(conn, did, send, now=lambda: 1_700_000_000)
    url, body, headers = sent[0]
    assert url == "https://example.test/hook"
    assert body.decode() == BODY
    expected = hmac.new(b"whsec_test", f"1700000000.{BODY}".encode(), hashlib.sha256).hexdigest()
    assert headers["Meridian-Signature"] == f"t=1700000000,v1={expected}"
    assert headers["Meridian-Event"] == "ping"
    assert status(conn, did) == ("delivered", 1, 204, None)


def test_a_refusal_is_retried_then_given_up(conn: psycopg.Connection[Any]) -> None:
    did = make(conn)

    def refuse(*_: Any) -> Response:
        return Response(500)

    for attempt in range(1, MAX_ATTEMPTS + 1):
        with pytest.raises(DeliveryFailed):
            deliver(conn, did, refuse)
        expected = "failed" if attempt == MAX_ATTEMPTS else "retrying"
        assert status(conn, did) == (expected, attempt, 500, "Answered 500")


def test_a_network_error_is_recorded(conn: psycopg.Connection[Any]) -> None:
    did = make(conn)

    def boom(*_: Any) -> Response:
        raise TimeoutError("timed out")

    with pytest.raises(DeliveryFailed):
        deliver(conn, did, boom)
    assert status(conn, did)[0:2] == ("retrying", 1)
    assert "TimeoutError" in str(status(conn, did)[3])


def test_a_turned_off_webhook_sends_nothing(conn: psycopg.Connection[Any]) -> None:
    did = make(conn, active=False)

    def never(*_: Any) -> Response:
        pytest.fail("should not send")

    assert deliver(conn, did, never) == {"skipped": "inactive"}
    assert status(conn, did)[0] == "failed"


def test_sign_matches_the_documented_format() -> None:
    assert sign("s", 1, "{}").startswith("t=1,v1=")
