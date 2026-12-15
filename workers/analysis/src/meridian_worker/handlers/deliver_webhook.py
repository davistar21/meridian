"""Send one webhook delivery: sign the stored body, POST it, record the outcome.

The body was fixed by the web app when the event happened, so every retry
sends the same bytes. A non-2xx answer or a network error raises, and the
queue retries with backoff; the delivery row says what happened each time.

Signature (Stripe-style, so receivers can reuse familiar code):
    Meridian-Signature: t=<unix seconds>,v1=<hex HMAC-SHA256(secret, "<t>.<body>")>
"""

from __future__ import annotations

import hashlib
import hmac
import os
import time
import urllib.error
import urllib.request
from collections.abc import Callable
from dataclasses import dataclass
from typing import Any

import psycopg

TIMEOUT_S = 10
USER_AGENT = "Meridian-Webhooks/1"
MAX_ATTEMPTS = 6  # WEBHOOK_MAX_ATTEMPTS in packages/core


class DeliveryFailed(Exception):
    pass


@dataclass(frozen=True)
class Response:
    status: int


Sender = Callable[[str, bytes, dict[str, str]], Response]


def sign(secret: str, timestamp: int, body: str) -> str:
    mac = hmac.new(secret.encode(), f"{timestamp}.{body}".encode(), hashlib.sha256)
    return f"t={timestamp},v1={mac.hexdigest()}"


def http_send(url: str, body: bytes, headers: dict[str, str]) -> Response:
    # The API only accepts http(s); checked again so a bad row can't open file: URLs.
    if not url.lower().startswith(("https://", "http://")):
        raise ValueError("Webhook URL must be http or https")
    req = urllib.request.Request(url, data=body, headers=headers, method="POST")  # noqa: S310
    try:
        with urllib.request.urlopen(req, timeout=TIMEOUT_S) as res:  # noqa: S310
            return Response(res.status)
    except urllib.error.HTTPError as err:
        return Response(err.code)


_LOAD = """
SELECT d.id::text, d.event, d.body, d.status, d.attempts, w.url, w.secret, w.active
FROM webhook_deliveries d JOIN webhooks w ON w.id = d.webhook_id
WHERE d.id = %s
"""


def deliver(
    conn: psycopg.Connection[Any],
    delivery_id: str,
    send: Sender = http_send,
    now: Callable[[], float] = time.time,
) -> dict[str, Any]:
    row = conn.execute(_LOAD, (delivery_id,)).fetchone()
    if row is None:
        # The webhook was deleted; its deliveries went with it.
        return {"skipped": "deleted"}
    _, event, body, status, attempts, url, secret, active = row
    if status == "delivered":
        return {"skipped": "already delivered"}
    if not active:
        conn.execute(
            "UPDATE webhook_deliveries SET status = 'failed', last_error = %s WHERE id = %s",
            ("Webhook turned off before it was sent", delivery_id),
        )
        conn.commit()
        return {"skipped": "inactive"}

    attempt = attempts + 1
    timestamp = int(now())
    headers = {
        "Content-Type": "application/json",
        "User-Agent": USER_AGENT,
        "Meridian-Event": event,
        "Meridian-Delivery": delivery_id,
        "Meridian-Signature": sign(secret, timestamp, body),
    }
    error: str | None = None
    code: int | None = None
    try:
        code = send(url, body.encode(), headers).status
        if not 200 <= code < 300:
            error = f"Answered {code}"
    except Exception as exc:  # network, DNS, TLS, timeout
        error = f"{type(exc).__name__}: {exc}"[:500]

    if error is None:
        conn.execute(
            "UPDATE webhook_deliveries SET status = 'delivered', attempts = %s,"
            " response_status = %s, last_error = NULL, delivered_at = now() WHERE id = %s",
            (attempt, code, delivery_id),
        )
        conn.commit()
        return {"status": code, "attempt": attempt}

    final = attempt >= MAX_ATTEMPTS
    conn.execute(
        "UPDATE webhook_deliveries SET status = %s, attempts = %s, response_status = %s,"
        " last_error = %s WHERE id = %s",
        ("failed" if final else "retrying", attempt, code, error, delivery_id),
    )
    conn.commit()
    raise DeliveryFailed(error)


def deliver_webhook(payload: dict[str, Any]) -> dict[str, Any]:
    database_url = os.environ.get("DATABASE_URL")
    if not database_url:
        raise RuntimeError("DATABASE_URL is required for deliver_webhook")
    with psycopg.connect(database_url) as conn:
        return deliver(conn, str(payload["deliveryId"]))
