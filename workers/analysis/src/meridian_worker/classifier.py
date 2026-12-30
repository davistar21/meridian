"""Incident classification behind a small, testable seam.

The mock provider is the default for tests and demos: it honours the observer's
selected category and otherwise uses transparent keyword rules. Model providers
are opt-in through ``CLASSIFIER_PROVIDER``: ``azure`` (reads keyframes too),
``groq`` (text only) or ``claude`` (imported lazily, so a mock-only run never
needs the SDK or an API key).

Neither provider receives the report's exact location or pseudonym. The note
and transcript are content, never log lines.
"""

from __future__ import annotations

import base64
import importlib
import json
import math
import os
import urllib.error
import urllib.request
from collections.abc import Callable, Sequence
from dataclasses import dataclass
from typing import Any, ClassVar, Protocol, cast

INCIDENT_TYPES: tuple[str, ...] = (
    "late_opening",
    "bvas_failure",
    "over_voting",
    "ballot_snatching",
    "violence_intimidation",
    "vote_buying",
    "prefilled_result_sheet",
    "collation_disruption",
    "declaration_under_duress",
    "other",
)

SYSTEM_PROMPT = """You classify Nigerian election incident reports for Meridian.
Choose exactly one category from this list:
late_opening, bvas_failure, over_voting, ballot_snatching,
violence_intimidation, vote_buying, prefilled_result_sheet,
collation_disruption, declaration_under_duress, other.

Use the observer's category when it is specific. Use the note, transcript and
keyframes to decide. If the evidence is ambiguous, choose "other" and lower the
confidence. Do not infer ethnicity, religion, party preference or identity.

Return JSON only, with exactly these keys:
{"type": "<category>", "confidence": <number from 0 to 1>, "reason": "<short reason>"}
"""


class ClassifierError(RuntimeError):
    """The classifier could not produce a valid result."""


@dataclass(frozen=True, slots=True)
class ClassifierInput:
    note: str | None
    transcript: str | None
    observer_type: str | None
    keyframes: tuple[bytes, ...] = ()


class Classifier(Protocol):
    def classify(self, item: ClassifierInput) -> dict[str, Any]:
        """Return a core ``ClassifierResult``-shaped dict."""
        ...


@dataclass(frozen=True, slots=True)
class _KeywordRule:
    incident_type: str
    keywords: tuple[str, ...]


_KEYWORD_RULES: tuple[_KeywordRule, ...] = (
    _KeywordRule("ballot_snatching", ("ballot box", "ballot snatch", "snatch", "cart away")),
    _KeywordRule(
        "vote_buying", ("vote buying", "bribe", "cash for vote", "buy vote", "inducement")
    ),
    _KeywordRule(
        "violence_intimidation",
        ("thug", "gun", "shoot", "attack", "intimidat", "fight", "violence", "kidnap"),
    ),
    _KeywordRule("bvas_failure", ("bvas", "scanner", "card reader", "machine fail", "device fail")),
    _KeywordRule("late_opening", ("late opening", "did not open", "not open", "arrived late")),
    _KeywordRule("over_voting", ("over voting", "over-voting", "too many ballot", "excess ballot")),
    _KeywordRule(
        "prefilled_result_sheet",
        ("prefilled", "pre-filled", "pre filled", "result sheet already", "falsified result"),
    ),
    _KeywordRule(
        "collation_disruption",
        ("collation", "result sheet", "ward collation", "collation officer"),
    ),
    _KeywordRule(
        "declaration_under_duress",
        ("under duress", "forced to sign", "coerced", "declaration under"),
    ),
)

PROVIDERS = ("mock", "claude", "azure", "groq")


def _text(item: ClassifierInput) -> str:
    return " ".join(part for part in (item.note, item.transcript) if part).lower()


def _result(provider: str, incident_type: str, confidence: float, reason: str) -> dict[str, Any]:
    return {
        "provider": provider,
        "type": incident_type,
        "confidence": max(0.0, min(1.0, confidence)),
        "reason": reason,
    }


class MockClassifier:
    """Deterministic, dependency-free classifier for tests and demos."""

    def classify(self, item: ClassifierInput) -> dict[str, Any]:
        if item.observer_type in INCIDENT_TYPES:
            return _result(
                "mock",
                item.observer_type,
                0.6,
                f"Mock classifier used the observer category {item.observer_type}.",
            )

        haystack = _text(item)
        for rule in _KEYWORD_RULES:
            if any(keyword in haystack for keyword in rule.keywords):
                return _result(
                    "mock",
                    rule.incident_type,
                    0.45,
                    f"Mock classifier matched a keyword for {rule.incident_type}.",
                )
        return _result(
            "mock",
            "other",
            0.2,
            "Mock classifier found no observer category or matching keyword.",
        )


class ClaudeClassifier:
    """Claude-backed classifier. Imported lazily so mock runs need no SDK."""

    def __init__(self, model: str, api_key: str | None = None) -> None:
        if not model:
            raise RuntimeError("CLASSIFIER_MODEL is required when CLASSIFIER_PROVIDER=claude")
        key = api_key or os.environ.get("ANTHROPIC_API_KEY")
        if not key:
            raise RuntimeError("ANTHROPIC_API_KEY is required when CLASSIFIER_PROVIDER=claude")
        self._model = model
        self._api_key = key

    def _content(self, item: ClassifierInput) -> list[dict[str, Any]]:
        parts = [
            "Observer category: " + (item.observer_type or "not provided"),
            "Note: " + (item.note or "not provided"),
            "Transcript: " + (item.transcript or "not provided"),
        ]
        content: list[dict[str, Any]] = [{"type": "text", "text": "\n".join(parts)}]
        for frame in item.keyframes[:8]:
            content.append(
                {
                    "type": "image",
                    "source": {
                        "type": "base64",
                        "media_type": "image/jpeg",
                        "data": base64.b64encode(frame).decode("ascii"),
                    },
                }
            )
        return content

    def classify(self, item: ClassifierInput) -> dict[str, Any]:
        anthropic: Any = importlib.import_module("anthropic")
        client: Any = anthropic.Anthropic(api_key=self._api_key)
        message: Any = client.messages.create(
            model=self._model,
            max_tokens=512,
            system=SYSTEM_PROMPT,
            messages=[{"role": "user", "content": self._content(item)}],
        )
        text = "".join(
            block.text
            for block in message.content
            if getattr(block, "type", None) == "text"
            and isinstance(getattr(block, "text", None), str)
        )
        return _parse_model_json(text, "claude")


def _parse_model_json(text: str, provider: str) -> dict[str, Any]:
    """Pull the JSON object out of a model reply and check it against the taxonomy."""
    start = text.find("{")
    end = text.rfind("}")
    if start < 0 or end <= start:
        raise ClassifierError("classifier response did not contain JSON")
    try:
        decoded: Any = json.loads(text[start : end + 1])
    except json.JSONDecodeError as err:
        raise ClassifierError("classifier response was not valid JSON") from err

    if not isinstance(decoded, dict):
        raise ClassifierError("classifier response was not a JSON object")
    raw = cast("dict[str, Any]", decoded)
    incident_type = raw.get("type")
    confidence = raw.get("confidence")
    reason = raw.get("reason")
    if incident_type not in INCIDENT_TYPES:
        raise ClassifierError("classifier returned an unknown incident type")
    if isinstance(confidence, bool) or not isinstance(confidence, (int, float)):
        raise ClassifierError("classifier returned an invalid confidence")
    confidence_value = float(confidence)
    if not math.isfinite(confidence_value) or not 0.0 <= confidence_value <= 1.0:
        raise ClassifierError("classifier confidence is out of range")
    if not isinstance(reason, str) or not reason.strip():
        raise ClassifierError("classifier returned no reason")
    return _result(provider, incident_type, confidence_value, reason.strip()[:500])


Transport = Callable[[str, dict[str, str], bytes], bytes]
"""POST (url, headers, body) and return the response body. Injectable for tests."""


def _urllib_post(url: str, headers: dict[str, str], body: bytes) -> bytes:
    request = urllib.request.Request(url, data=body, headers=headers, method="POST")  # noqa: S310
    try:
        with urllib.request.urlopen(request, timeout=60) as response:  # noqa: S310
            return cast("bytes", response.read())
    except urllib.error.HTTPError as err:
        # Only the status: the provider's message can echo our prompt.
        raise ClassifierError(f"model request failed with HTTP {err.code}") from None
    except urllib.error.URLError:
        raise ClassifierError("model service could not be reached") from None


class _ChatCompletionsClassifier:
    """A classifier over an OpenAI-style chat-completions API.

    Uses the standard library only, so the worker image needs no extra SDK. Sends
    the observer's category, note, transcript and, where the model reads images,
    up to 8 keyframes; never GPS, pseudonym or device data (the payload doesn't
    carry them).
    """

    provider = ""
    # Sampling settings differ by model family, so each provider sets its own.
    options: ClassVar[dict[str, Any]] = {}

    def __init__(
        self,
        url: str,
        headers: dict[str, str],
        model: str,
        send_images: bool,
        transport: Transport | None,
    ) -> None:
        self._url = url
        # Some providers' firewalls refuse urllib's default User-Agent.
        self._headers = {
            "content-type": "application/json",
            "user-agent": "meridian-worker",
            **headers,
        }
        self._model = model
        self._send_images = send_images
        self._post = transport or _urllib_post

    def _content(self, item: ClassifierInput) -> list[dict[str, Any]] | str:
        text = "\n".join(
            [
                "Observer category: " + (item.observer_type or "not provided"),
                "Note: " + (item.note or "not provided"),
                "Transcript: " + (item.transcript or "not provided"),
            ]
        )
        if not self._send_images:
            return text
        content: list[dict[str, Any]] = [{"type": "text", "text": text}]
        for frame in item.keyframes[:8]:
            data = base64.b64encode(frame).decode("ascii")
            content.append(
                {
                    "type": "image_url",
                    "image_url": {"url": f"data:image/jpeg;base64,{data}", "detail": "low"},
                }
            )
        return content

    def classify(self, item: ClassifierInput) -> dict[str, Any]:
        body = {
            "model": self._model,
            **self.options,
            "response_format": {"type": "json_object"},
            "messages": [
                {"role": "system", "content": SYSTEM_PROMPT},
                {"role": "user", "content": self._content(item)},
            ],
        }
        raw = self._post(self._url, self._headers, json.dumps(body).encode("utf-8"))
        try:
            decoded: Any = json.loads(raw)
            text = decoded["choices"][0]["message"]["content"]
        except (ValueError, KeyError, IndexError, TypeError) as err:
            raise ClassifierError("the model returned an unexpected response") from err
        if not isinstance(text, str):
            raise ClassifierError("the model returned no text")
        return _parse_model_json(text, self.provider)


class AzureOpenAIClassifier(_ChatCompletionsClassifier):
    """Azure OpenAI (Microsoft Foundry) over the v1 chat-completions API, with keyframes."""

    provider = "azure"
    # The GPT-5.4 family rejects `temperature` and `max_tokens`.
    options: ClassVar[dict[str, Any]] = {"reasoning_effort": "none", "max_completion_tokens": 300}

    def __init__(
        self,
        endpoint: str,
        api_key: str,
        deployment: str,
        transport: Transport | None = None,
    ) -> None:
        if not endpoint or not endpoint.startswith("https://"):
            raise RuntimeError("AZURE_OPENAI_ENDPOINT must be an https:// URL")
        if not api_key:
            raise RuntimeError("AZURE_OPENAI_API_KEY is required when CLASSIFIER_PROVIDER=azure")
        if not deployment:
            raise RuntimeError("AZURE_OPENAI_DEPLOYMENT is required when CLASSIFIER_PROVIDER=azure")
        super().__init__(
            endpoint.rstrip("/") + "/openai/v1/chat/completions",
            {"api-key": api_key},
            deployment,
            send_images=True,
            transport=transport,
        )


GROQ_DEFAULT_MODEL = "openai/gpt-oss-120b"


class GroqClassifier(_ChatCompletionsClassifier):
    """Groq, a fallback while Azure OpenAI isn't available.

    Text only: the note, transcript and observer category. Groq's current models
    don't read images, so keyframes are never sent.
    """

    provider = "groq"
    options: ClassVar[dict[str, Any]] = {"temperature": 0, "max_tokens": 600}

    def __init__(
        self,
        api_key: str,
        model: str = GROQ_DEFAULT_MODEL,
        transport: Transport | None = None,
    ) -> None:
        if not api_key:
            raise RuntimeError("GROQ_API_KEY is required when CLASSIFIER_PROVIDER=groq")
        super().__init__(
            "https://api.groq.com/openai/v1/chat/completions",
            {"authorization": f"Bearer {api_key}"},
            model or GROQ_DEFAULT_MODEL,
            send_images=False,
            transport=transport,
        )


def validate_result(result: dict[str, Any]) -> dict[str, Any]:
    """Check a classifier result before it reaches the database."""
    provider = result.get("provider")
    incident_type = result.get("type")
    confidence = result.get("confidence")
    reason = result.get("reason")
    if provider not in PROVIDERS:
        raise ClassifierError("classifier provider is invalid")
    if incident_type not in INCIDENT_TYPES:
        raise ClassifierError("classifier type is invalid")
    if isinstance(confidence, bool) or not isinstance(confidence, (int, float)):
        raise ClassifierError("classifier confidence is invalid")
    confidence_value = float(confidence)
    if not math.isfinite(confidence_value) or not 0.0 <= confidence_value <= 1.0:
        raise ClassifierError("classifier confidence is out of range")
    if not isinstance(reason, str) or not reason.strip():
        raise ClassifierError("classifier reason is invalid")
    return _result(provider, incident_type, confidence_value, reason.strip()[:500])


def from_env() -> Classifier:
    provider = os.environ.get("CLASSIFIER_PROVIDER", "mock").strip().lower()
    if provider == "mock":
        return MockClassifier()
    if provider == "claude":
        model = os.environ.get("CLASSIFIER_MODEL", "").strip()
        return ClaudeClassifier(model)
    if provider == "azure":
        return AzureOpenAIClassifier(
            os.environ.get("AZURE_OPENAI_ENDPOINT", "").strip(),
            os.environ.get("AZURE_OPENAI_API_KEY", "").strip(),
            os.environ.get("AZURE_OPENAI_DEPLOYMENT", "").strip(),
        )
    if provider == "groq":
        return GroqClassifier(
            os.environ.get("GROQ_API_KEY", "").strip(),
            os.environ.get("CLASSIFIER_MODEL", "").strip() or GROQ_DEFAULT_MODEL,
        )
    raise RuntimeError(f"unknown CLASSIFIER_PROVIDER: {provider}")


def keyword_types(text: str) -> Sequence[str]:
    """Expose the rule categories for a small, deterministic unit test."""
    haystack = text.lower()
    return tuple(
        rule.incident_type for rule in _KEYWORD_RULES if any(k in haystack for k in rule.keywords)
    )
