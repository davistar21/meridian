"""Evaluation harness tests. They use the mock classifier and synthetic features."""

from __future__ import annotations

import json
import math
from datetime import UTC, datetime
from pathlib import Path
from typing import Any, cast

import pytest

from meridian_worker.classifier import ClassifierError, ClassifierInput, MockClassifier
from meridian_worker.eval import classifier as classifier_eval
from meridian_worker.eval import liveness as liveness_eval
from meridian_worker.eval.common import EvalError, detection_metrics
from meridian_worker.liveness import Context, LivenessFeatures


def _context() -> Context:
    return Context(
        distance_to_ward_m=100.0,
        captured_at=datetime(2027, 1, 16, 10, tzinfo=UTC),
        election_window=(
            datetime(2027, 1, 16, 7, tzinfo=UTC),
            datetime(2027, 1, 16, 18, tzinfo=UTC),
        ),
        clock_jump_ms=0.0,
    )


def _write_case(path: Path, case: dict[str, Any]) -> None:
    path.write_text(json.dumps(case) + "\n", encoding="utf-8")


def test_detection_metrics_counts_flags_and_inconclusive() -> None:
    score = detection_metrics(
        ["screen", "screen", "real", "real", "real"],
        ["flag", "inconclusive", "flag", "pass", "inconclusive"],
    )
    assert score.flagged_screen == 1
    assert score.missed_screen == 1
    assert score.flagged_real == 1
    assert score.precision == pytest.approx(0.5)
    assert score.recall == pytest.approx(0.5)
    assert score.inconclusive_rate == pytest.approx(0.4)
    assert score.confusion.count("screen", "inconclusive") == 1


def test_detection_metrics_handles_no_flags() -> None:
    score = detection_metrics(["screen"], ["inconclusive"])
    assert score.precision is None
    assert score.recall == 0.0
    assert score.inconclusive_rate == 1.0


def test_classifier_evaluation_reports_accuracy_and_errors() -> None:
    cases = [
        classifier_eval.ClassifierCase(
            "c1", "They bribed voters.", None, "vote_buying", "vote_buying"
        ),
        classifier_eval.ClassifierCase(
            "c2",
            "They snatched the ballot box.",
            None,
            None,
            "ballot_snatching",
        ),
    ]
    evaluation = classifier_eval.evaluate(cases, MockClassifier(), "mock")
    assert evaluation.accuracy == 1.0
    assert evaluation.macro_f1 == 1.0
    assert evaluation.errors == ()


def test_classifier_evaluation_records_misclassifications() -> None:
    evaluation = classifier_eval.evaluate(
        [classifier_eval.ClassifierCase("c1", "They bribed voters.", None, "vote_buying", "other")],
        MockClassifier(),
        "mock",
    )
    assert evaluation.accuracy == 0.0
    assert evaluation.errors == ({"id": "c1", "expected": "other", "predicted": "vote_buying"},)


def test_classifier_text_does_not_include_case_content() -> None:
    evaluation = classifier_eval.evaluate(
        [classifier_eval.ClassifierCase("c1", "Sensitive note", None, "vote_buying", "other")],
        MockClassifier(),
        "mock",
    )
    report = classifier_eval.as_text(evaluation)
    assert "Sensitive note" not in report
    assert "c1" in report


def test_classifier_case_parser_rejects_unknown_expected_type(tmp_path: Path) -> None:
    path = tmp_path / "cases.jsonl"
    _write_case(path, {"id": "c1", "expectedType": "invented"})
    with pytest.raises(EvalError, match="expectedType"):
        classifier_eval.load_cases(path)


def test_classifier_cli_defaults_to_mock(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    path = tmp_path / "cases.jsonl"
    _write_case(
        path,
        {
            "id": "c1",
            "note": "They bribed voters.",
            "observerType": "vote_buying",
            "expectedType": "vote_buying",
        },
    )
    assert classifier_eval.main(["--cases", str(path), "--json"]) == 0
    payload = cast("dict[str, Any]", json.loads(capsys.readouterr().out))
    assert payload["provider"] == "mock"
    assert payload["accuracy"] == 1.0


def test_liveness_evaluation_marks_missing_features_inconclusive() -> None:
    cases = [liveness_eval.LivenessCase("clip-1", "real", LivenessFeatures(context=_context()))]
    evaluation = liveness_eval.evaluate(cases)
    combined = evaluation.signals["combined"]
    assert evaluation.real == 1
    assert combined.inconclusive_rate == 1.0


def test_liveness_evaluation_flags_a_periodic_screen() -> None:
    samples = tuple(math.sin(2.0 * math.pi * 4 * index / 128) for index in range(128))
    case = liveness_eval.LivenessCase(
        "clip-1",
        "screen",
        LivenessFeatures(context=_context(), luminance_profile=samples),
    )
    evaluation = liveness_eval.evaluate([case])
    combined = evaluation.signals["combined"]
    assert combined.flagged_screen == 1
    assert combined.precision == 1.0
    assert combined.recall == 1.0


def test_liveness_case_parser_uses_neutral_context(tmp_path: Path) -> None:
    path = tmp_path / "cases.jsonl"
    _write_case(path, {"label": "real"})
    cases = liveness_eval.load_cases(path)
    assert len(cases) == 1
    assert cases[0].features.context == _context()
    assert cases[0].features.motion_energy is None


def test_liveness_case_parser_rejects_unknown_label(tmp_path: Path) -> None:
    path = tmp_path / "cases.jsonl"
    _write_case(path, {"label": "maybe"})
    with pytest.raises(EvalError, match="label"):
        liveness_eval.load_cases(path)


def test_liveness_cli_emits_json(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    path = tmp_path / "cases.jsonl"
    _write_case(path, {"id": "clip-1", "label": "screen"})
    assert liveness_eval.main(["--cases", str(path), "--json"]) == 0
    payload = cast("dict[str, Any]", json.loads(capsys.readouterr().out))
    assert payload["screen"] == 1
    assert "combined" in payload["signals"]


def test_liveness_cli_writes_json_into_a_new_directory(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    path = tmp_path / "cases.jsonl"
    _write_case(path, {"label": "real"})
    out = tmp_path / "reports" / "liveness.json"
    assert liveness_eval.main(["--cases", str(path), "--json", "--out", str(out)]) == 0
    payload = cast("dict[str, Any]", json.loads(out.read_text(encoding="utf-8")))
    assert payload["cases"] == 1
    assert capsys.readouterr().out == ""


class _FlakyClassifier:
    """Rate-limits once, then fails for good on the second case."""

    def __init__(self) -> None:
        self.calls = 0

    def classify(self, item: ClassifierInput) -> dict[str, Any]:
        self.calls += 1
        if self.calls == 1:
            raise ClassifierError("model request failed with HTTP 429")
        if self.calls == 2:
            return MockClassifier().classify(item)
        raise ClassifierError("model request failed with HTTP 400")


def test_classifier_evaluation_retries_rate_limits_and_counts_failures() -> None:
    waits: list[float] = []
    evaluation = classifier_eval.evaluate(
        [
            classifier_eval.ClassifierCase("c1", "They bribed voters.", None, None, "vote_buying"),
            classifier_eval.ClassifierCase("c2", "Queue moving.", None, None, "other"),
        ],
        _FlakyClassifier(),
        "groq",
        delay=2.0,
        sleep=waits.append,
    )
    assert evaluation.cases == 2
    assert evaluation.failed == 1
    assert evaluation.accuracy == 0.5
    assert evaluation.errors[0]["predicted"] == "failed"
    # One back-off for the 429, then the spacing before the second case.
    assert waits[:2] == [5.0, 2.0]
