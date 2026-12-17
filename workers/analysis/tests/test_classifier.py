"""Classifier tests use the mock provider only; no paid API calls."""

import json
from typing import Any

import pytest

from meridian_worker.classifier import (
    AzureOpenAIClassifier,
    ClassifierError,
    ClassifierInput,
    ClaudeClassifier,
    GroqClassifier,
    MockClassifier,
    from_env,
    keyword_types,
    validate_result,
)


def _input(
    *,
    note: str | None = None,
    transcript: str | None = None,
    observer_type: str | None = None,
) -> ClassifierInput:
    return ClassifierInput(note=note, transcript=transcript, observer_type=observer_type)


def test_mock_prefers_the_observer_category() -> None:
    result = MockClassifier().classify(_input(observer_type="vote_buying"))
    assert result["provider"] == "mock"
    assert result["type"] == "vote_buying"
    assert result["confidence"] == 0.6


def test_mock_matches_a_transparent_keyword_rule() -> None:
    result = MockClassifier().classify(_input(note="They snatched the ballot box."))
    assert result["type"] == "ballot_snatching"
    assert result["confidence"] < 0.6


def test_mock_falls_back_to_other() -> None:
    result = MockClassifier().classify(_input(note="Something unusual happened."))
    assert result["type"] == "other"
    assert result["confidence"] == 0.2


def test_keyword_rule_categories_are_deterministic() -> None:
    assert keyword_types("bribe voters with cash") == ("vote_buying",)
    assert keyword_types("prefilled result") == ("prefilled_result_sheet",)


def test_validate_result_rejects_unknown_values() -> None:
    with pytest.raises(ClassifierError):
        validate_result({"provider": "mock", "type": "invented", "confidence": 0.5, "reason": "x"})
    with pytest.raises(ClassifierError):
        validate_result({"provider": "other", "type": "other", "confidence": 0.5, "reason": "x"})
    with pytest.raises(ClassifierError):
        validate_result({"provider": "mock", "type": "other", "confidence": 1.5, "reason": "x"})


def test_validate_result_trims_reason_and_rejects_empty_reason() -> None:
    result = validate_result(
        {"provider": "mock", "type": "other", "confidence": 0.5, "reason": "  reason  "}
    )
    assert result["confidence"] == 0.5
    assert result["reason"] == "reason"
    with pytest.raises(ClassifierError):
        validate_result({"provider": "mock", "type": "other", "confidence": 0.5, "reason": " "})


def test_from_env_defaults_to_mock(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("CLASSIFIER_PROVIDER", raising=False)
    assert isinstance(from_env(), MockClassifier)


def test_claude_requires_explicit_configuration(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("CLASSIFIER_PROVIDER", "claude")
    monkeypatch.delenv("CLASSIFIER_MODEL", raising=False)
    with pytest.raises(RuntimeError, match="CLASSIFIER_MODEL"):
        from_env()
    monkeypatch.setenv("CLASSIFIER_MODEL", "test-model")
    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)
    with pytest.raises(RuntimeError, match="ANTHROPIC_API_KEY"):
        ClaudeClassifier("test-model")


def _azure_reply(content: str) -> bytes:
    return json.dumps({"choices": [{"message": {"content": content}}]}).encode()


def test_azure_classifier_sends_frames_and_parses_json() -> None:
    sent: dict[str, Any] = {}

    def transport(url: str, headers: dict[str, str], body: bytes) -> bytes:
        sent.update(url=url, headers=headers, body=json.loads(body))
        return _azure_reply('{"type": "vote_buying", "confidence": 0.8, "reason": "cash"}')

    classifier = AzureOpenAIClassifier(
        "https://x.openai.azure.com/", "key", "gpt-mini", transport=transport
    )
    result = classifier.classify(
        ClassifierInput(note="money", transcript=None, observer_type="other", keyframes=(b"jpg",))
    )
    assert result == {
        "provider": "azure",
        "type": "vote_buying",
        "confidence": 0.8,
        "reason": "cash",
    }
    assert sent["url"] == "https://x.openai.azure.com/openai/v1/chat/completions"
    assert sent["headers"]["api-key"] == "key"
    assert sent["body"]["model"] == "gpt-mini"
    assert not {"temperature", "max_tokens"} & sent["body"].keys()
    parts = sent["body"]["messages"][1]["content"]
    assert parts[1]["image_url"]["url"].startswith("data:image/jpeg;base64,")


def test_azure_classifier_rejects_unknown_type() -> None:
    def transport(_url: str, _headers: dict[str, str], _body: bytes) -> bytes:
        return _azure_reply('{"type": "rigging", "confidence": 1, "reason": "x"}')

    classifier = AzureOpenAIClassifier(
        "https://x.openai.azure.com",
        "key",
        "d",
        transport=transport,
    )
    with pytest.raises(ClassifierError):
        classifier.classify(
            ClassifierInput(note=None, transcript=None, observer_type=None, keyframes=())
        )


def test_azure_classifier_needs_its_settings() -> None:
    with pytest.raises(RuntimeError):
        AzureOpenAIClassifier("http://insecure", "key", "d")
    with pytest.raises(RuntimeError):
        AzureOpenAIClassifier("https://x", "", "d")


def test_groq_classifier_sends_text_only_with_a_bearer_key() -> None:
    sent: dict[str, Any] = {}

    def transport(url: str, headers: dict[str, str], body: bytes) -> bytes:
        sent.update(url=url, headers=headers, body=json.loads(body))
        return _azure_reply('{"type": "bvas_failure", "confidence": 0.9, "reason": "BVAS"}')

    classifier = GroqClassifier("gsk", transport=transport)
    result = classifier.classify(
        ClassifierInput(
            note="BVAS down", transcript="it failed", observer_type=None, keyframes=(b"jpg",)
        )
    )
    assert result["provider"] == "groq"
    assert result["type"] == "bvas_failure"
    assert sent["url"] == "https://api.groq.com/openai/v1/chat/completions"
    assert sent["headers"]["authorization"] == "Bearer gsk"
    assert sent["headers"]["user-agent"] == "meridian-worker"
    user = sent["body"]["messages"][1]["content"]
    # Text only: the keyframe is never sent.
    assert isinstance(user, str)
    assert "BVAS down" in user
    assert "it failed" in user


def test_groq_classifier_needs_a_key_and_is_chosen_from_env(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    with pytest.raises(RuntimeError):
        GroqClassifier("")
    monkeypatch.setenv("CLASSIFIER_PROVIDER", "groq")
    monkeypatch.setenv("GROQ_API_KEY", "gsk")
    assert isinstance(from_env(), GroqClassifier)
