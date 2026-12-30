"""Offline classifier evaluation on labelled scripted reports.

Cases are JSONL objects with ``id``, ``note``, ``transcript``,
``observerType`` and ``expectedType``. The deterministic mock classifier is the
default; ``--provider claude`` is opt-in and makes paid API calls. The report
prints aggregate metrics and case IDs only, never note or transcript text.
"""

from __future__ import annotations

import argparse
import os
import sys
import time
from collections.abc import Callable, Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import Any, cast

from ..classifier import (
    GROQ_DEFAULT_MODEL,
    INCIDENT_TYPES,
    AzureOpenAIClassifier,
    Classifier,
    ClassifierError,
    ClassifierInput,
    ClaudeClassifier,
    GroqClassifier,
    MockClassifier,
    validate_result,
)
from .common import (
    ClassScore,
    Confusion,
    EvalError,
    class_scores,
    confusion_dict,
    confusion_matrix,
    emit_json,
    emit_text,
    format_metric,
    macro_f1,
    optional_string,
    read_jsonl,
    reject_unknown,
    required_string,
)

CASE_FIELDS = ("id", "note", "transcript", "observerType", "expectedType")


@dataclass(frozen=True, slots=True)
class ClassifierCase:
    case_id: str
    note: str | None
    transcript: str | None
    observer_type: str | None
    expected_type: str


@dataclass(frozen=True, slots=True)
class ClassifierEvaluation:
    provider: str
    cases: int
    accuracy: float
    macro_f1: float
    per_class: dict[str, ClassScore]
    confusion: Confusion
    errors: tuple[dict[str, str], ...]
    failed: int = 0


def parse_case(raw: dict[str, Any], number: int) -> ClassifierCase:
    label = f"case {number}"
    reject_unknown(raw, CASE_FIELDS, label)
    case_id = optional_string(raw, "id", label, max_length=200)
    if case_id is None or case_id == "":
        case_id = f"case-{number}"
    note = optional_string(raw, "note", label, max_length=4000)
    transcript = optional_string(raw, "transcript", label, max_length=20_000)
    observer = optional_string(raw, "observerType", label, max_length=64)
    if observer is not None and observer not in INCIDENT_TYPES:
        raise EvalError(f"{label}.observerType is not a known incident type")
    expected = required_string(raw, "expectedType", label, max_length=64)
    if expected not in INCIDENT_TYPES:
        raise EvalError(f"{label}.expectedType is not a known incident type")
    return ClassifierCase(case_id, note, transcript, observer, expected)


def load_cases(path: Path) -> list[ClassifierCase]:
    return [parse_case(row, number) for number, row in enumerate(read_jsonl(path), start=1)]


def build_classifier(provider: str, model: str | None) -> Classifier:
    if provider == "mock":
        return MockClassifier()
    if provider == "claude":
        resolved = (model or os.environ.get("CLASSIFIER_MODEL", "")).strip()
        if not resolved:
            raise EvalError("--model or CLASSIFIER_MODEL is required for the claude provider")
        return ClaudeClassifier(resolved)
    if provider == "groq":
        return GroqClassifier(
            os.environ.get("GROQ_API_KEY", "").strip(),
            (model or os.environ.get("CLASSIFIER_MODEL", "")).strip() or GROQ_DEFAULT_MODEL,
        )
    if provider == "azure":
        return AzureOpenAIClassifier(
            os.environ.get("AZURE_OPENAI_ENDPOINT", "").strip(),
            os.environ.get("AZURE_OPENAI_API_KEY", "").strip(),
            (model or os.environ.get("AZURE_OPENAI_DEPLOYMENT", "")).strip(),
        )
    raise EvalError(f"unknown classifier provider: {provider}")


def _classify_with_retry(
    classifier: Classifier, item: ClassifierInput, sleep: Callable[[float], None] = time.sleep
) -> dict[str, Any]:
    """Retry a rate-limited request a few times; anything else fails the run."""
    for wait in (5.0, 15.0, 45.0):
        try:
            return classifier.classify(item)
        except ClassifierError as err:
            if "HTTP 429" not in str(err):
                raise
            sleep(wait)
    return classifier.classify(item)


def evaluate(
    cases: Sequence[ClassifierCase],
    classifier: Classifier,
    provider: str,
    delay: float = 0.0,
    sleep: Callable[[float], None] = time.sleep,
) -> ClassifierEvaluation:
    """Score every case. A case the provider fails on counts as wrong, not as a crash.

    Accuracy is over all cases; the confusion matrix and F1 cover answered cases only.
    """
    if not cases:
        raise EvalError("no cases to evaluate")
    expected: list[str] = []
    predicted: list[str] = []
    errors: list[dict[str, str]] = []
    failed = 0
    for number, case in enumerate(cases):
        if delay and number:
            sleep(delay)
        try:
            result = validate_result(
                _classify_with_retry(
                    classifier,
                    ClassifierInput(
                        note=case.note,
                        transcript=case.transcript,
                        observer_type=case.observer_type,
                    ),
                    sleep,
                )
            )
        except ClassifierError as err:
            failed += 1
            errors.append(
                {
                    "id": case.case_id,
                    "expected": case.expected_type,
                    "predicted": "failed",
                    "error": str(err),
                }
            )
            continue
        classified = str(result["type"])
        expected.append(case.expected_type)
        predicted.append(classified)
        if classified != case.expected_type:
            errors.append(
                {
                    "id": case.case_id,
                    "expected": case.expected_type,
                    "predicted": classified,
                }
            )
    confusion = confusion_matrix(expected, predicted, INCIDENT_TYPES, INCIDENT_TYPES)
    scores = class_scores(confusion)
    correct = sum(confusion.matrix[index][index] for index in range(len(INCIDENT_TYPES)))
    return ClassifierEvaluation(
        provider=provider,
        cases=len(cases),
        accuracy=correct / len(cases),
        failed=failed,
        macro_f1=macro_f1(scores),
        per_class=scores,
        confusion=confusion,
        errors=tuple(errors),
    )


def as_dict(evaluation: ClassifierEvaluation) -> dict[str, Any]:
    return {
        "provider": evaluation.provider,
        "cases": evaluation.cases,
        "accuracy": evaluation.accuracy,
        "macroF1": evaluation.macro_f1,
        "failed": evaluation.failed,
        "perClass": {
            label: {
                "precision": score.precision,
                "recall": score.recall,
                "f1": score.f1,
                "support": score.support,
            }
            for label, score in evaluation.per_class.items()
        },
        "confusionMatrix": confusion_dict(evaluation.confusion),
        "errors": list(evaluation.errors),
    }


def as_text(evaluation: ClassifierEvaluation) -> str:
    lines = [
        "Classifier evaluation",
        f"provider: {evaluation.provider}",
        f"cases: {evaluation.cases}",
        f"accuracy: {evaluation.accuracy:.3f}",
        f"macro F1: {evaluation.macro_f1:.3f}",
        f"failed requests: {evaluation.failed}",
        "",
        f"{'label':<22} {'precision':>9} {'recall':>7} {'f1':>6} {'support':>7}",
    ]
    for label, score in evaluation.per_class.items():
        lines.append(
            f"{label:<22} {format_metric(score.precision):>9} "
            f"{format_metric(score.recall):>7} {format_metric(score.f1):>6} "
            f"{score.support:>7}"
        )
    lines.extend(
        [
            "",
            "Confusion matrix (rows=expected, columns=predicted)",
            f"{'expected \\ predicted':<22}"
            + "".join(label[:6].rjust(7) for label in evaluation.confusion.columns),
        ]
    )
    for label, row in zip(evaluation.confusion.rows, evaluation.confusion.matrix, strict=True):
        lines.append(label.ljust(22) + "".join(str(value).rjust(7) for value in row))
    if evaluation.errors:
        lines.extend(["", "Errors (first 20)"])
        for error in evaluation.errors[:20]:
            lines.append(
                f"{error['id']}: expected {error['expected']}, predicted {error['predicted']}"
            )
    return "\n".join(lines)


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Evaluate the incident classifier on labelled JSONL cases."
    )
    parser.add_argument("--cases", type=Path, required=True, help="JSONL file of labelled cases")
    parser.add_argument("--provider", choices=("mock", "claude", "groq", "azure"), default="mock")
    parser.add_argument(
        "--model", help="model id (or CLASSIFIER_MODEL; for azure, AZURE_OPENAI_DEPLOYMENT)"
    )
    parser.add_argument("--delay", type=float, default=0.0, help="seconds to wait between requests")
    parser.add_argument("--out", type=Path, help="write the report to this file")
    parser.add_argument("--json", action="store_true", help="emit JSON")
    args = parser.parse_args(argv)
    try:
        provider = cast("str", args.provider)
        model = cast("str | None", args.model)
        cases_path = cast("Path", args.cases)
        out = cast("Path | None", args.out)
        json_flag = cast("bool", args.json)
        if provider != "mock":
            print(
                f"warning: the {provider} provider sends every case to a hosted model",
                file=sys.stderr,
            )
        cases = load_cases(cases_path)
        classifier = build_classifier(provider, model)
        evaluation = evaluate(cases, classifier, provider, cast("float", args.delay))
    except (EvalError, ClassifierError, RuntimeError) as err:
        print(f"error: {err}", file=sys.stderr)
        return 1
    if json_flag:
        emit_json(as_dict(evaluation), out)
    else:
        emit_text(as_text(evaluation), out)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
