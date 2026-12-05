"""Classifier tests use the mock provider only; no paid API calls."""

import pytest

from meridian_worker.classifier import (
    ClassifierError,
    ClassifierInput,
    ClaudeClassifier,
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
