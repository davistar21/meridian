"""Offline liveness evaluation on derived-feature JSONL cases.

Each case carries a ``label`` of ``real`` or ``screen`` and optional
``motionEnergy``, ``gyroMagnitude`` and ``luminanceProfile`` series. Missing
features stay inconclusive, matching the worker. The script reports precision,
recall and the inconclusive rate for each signal and for the combined verdict.

The feature extractor that turns recorded clips into these series is a separate
fine-tuning task; this runner is deliberately independent of the media stack.
"""

from __future__ import annotations

import argparse
import sys
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path
from typing import Any, Literal, cast

from ..liveness import Context, LivenessFeatures, analyse
from .common import (
    DetectionScore,
    EvalError,
    confusion_dict,
    datetime_value,
    detection_metrics,
    emit_json,
    emit_text,
    format_metric,
    number_sequence,
    object_field,
    optional_number,
    optional_string,
    read_jsonl,
    reject_unknown,
    required_string,
)

Label = Literal["real", "screen"]

SIGNALS = ("motion_consistency", "screen_artefacts", "context")
VERDICTS = ("pass", "flag", "inconclusive")
CASE_FIELDS = (
    "id",
    "label",
    "context",
    "motionEnergy",
    "gyroMagnitude",
    "luminanceProfile",
)
CONTEXT_FIELDS = ("distanceToWardM", "capturedAt", "electionWindow", "clockJumpMs")

DEFAULT_CONTEXT = Context(
    distance_to_ward_m=100.0,
    captured_at=datetime(2027, 1, 16, 10, tzinfo=UTC),
    election_window=(
        datetime(2027, 1, 16, 7, tzinfo=UTC),
        datetime(2027, 1, 16, 18, tzinfo=UTC),
    ),
    clock_jump_ms=0.0,
)


@dataclass(frozen=True, slots=True)
class LivenessCase:
    case_id: str
    label: Label
    features: LivenessFeatures


@dataclass(frozen=True, slots=True)
class LivenessEvaluation:
    cases: int
    real: int
    screen: int
    signals: dict[str, DetectionScore]


def parse_context(value: object, label: str) -> Context:
    context_label = f"{label}.context"
    obj = object_field(value, context_label)
    reject_unknown(obj, CONTEXT_FIELDS, context_label)
    window_label = f"{context_label}.electionWindow"
    window = object_field(obj.get("electionWindow"), window_label)
    reject_unknown(window, ("start", "end"), window_label)
    start = datetime_value(window, "start", window_label)
    end = datetime_value(window, "end", window_label)
    if end < start:
        raise EvalError(f"{window_label}.end must not precede start")
    if "distanceToWardM" not in obj:
        raise EvalError(f"{context_label}.distanceToWardM is required")
    distance = optional_number(obj, "distanceToWardM", context_label, nonnegative=True)
    if "clockJumpMs" not in obj:
        raise EvalError(f"{context_label}.clockJumpMs is required")
    clock_jump = optional_number(obj, "clockJumpMs", context_label, nonnegative=True)
    if clock_jump is None:
        raise EvalError(f"{context_label}.clockJumpMs is required")
    return Context(
        distance_to_ward_m=distance,
        captured_at=datetime_value(obj, "capturedAt", context_label),
        election_window=(start, end),
        clock_jump_ms=clock_jump,
    )


def parse_case(raw: dict[str, Any], number: int) -> LivenessCase:
    label = f"case {number}"
    reject_unknown(raw, CASE_FIELDS, label)
    case_id = optional_string(raw, "id", label, max_length=200)
    if case_id is None or case_id == "":
        case_id = f"case-{number}"
    raw_label = required_string(raw, "label", label, max_length=16)
    if raw_label not in ("real", "screen"):
        raise EvalError(f"{label}.label must be real or screen")
    context = DEFAULT_CONTEXT
    if "context" in raw and raw["context"] is not None:
        context = parse_context(raw["context"], label)
    return LivenessCase(
        case_id=case_id,
        label=raw_label,
        features=LivenessFeatures(
            context=context,
            motion_energy=number_sequence(raw, "motionEnergy", label),
            gyro_magnitude=number_sequence(raw, "gyroMagnitude", label),
            luminance_profile=number_sequence(raw, "luminanceProfile", label),
        ),
    )


def load_cases(path: Path) -> list[LivenessCase]:
    return [parse_case(row, number) for number, row in enumerate(read_jsonl(path), start=1)]


def evaluate(cases: Sequence[LivenessCase]) -> LivenessEvaluation:
    if not cases:
        raise EvalError("no cases to evaluate")
    expected = [case.label for case in cases]
    verdicts: dict[str, list[str]] = {name: [] for name in (*SIGNALS, "combined")}
    for case in cases:
        result = analyse(case.features)
        combined = result.get("verdict")
        if not isinstance(combined, str) or combined not in VERDICTS:
            raise EvalError("liveness result had an unknown combined verdict")
        verdicts["combined"].append(combined)
        raw_signals = result.get("signals")
        if not isinstance(raw_signals, list):
            raise EvalError("liveness result had no signals")
        by_name: dict[str, str] = {}
        for raw_signal in cast("list[object]", raw_signals):
            signal = object_field(raw_signal, "liveness signal")
            name = signal.get("name")
            verdict = signal.get("verdict")
            if not isinstance(name, str) or name not in SIGNALS:
                raise EvalError("liveness result had an unknown signal")
            if not isinstance(verdict, str) or verdict not in VERDICTS:
                raise EvalError("liveness result had an unknown verdict")
            by_name[name] = verdict
        for name in SIGNALS:
            if name not in by_name:
                raise EvalError(f"liveness result is missing {name}")
            verdicts[name].append(by_name[name])
    return LivenessEvaluation(
        cases=len(cases),
        real=expected.count("real"),
        screen=expected.count("screen"),
        signals={name: detection_metrics(expected, values) for name, values in verdicts.items()},
    )


def as_dict(evaluation: LivenessEvaluation) -> dict[str, Any]:
    return {
        "cases": evaluation.cases,
        "real": evaluation.real,
        "screen": evaluation.screen,
        "signals": {
            name: {
                "precision": score.precision,
                "recall": score.recall,
                "inconclusiveRate": score.inconclusive_rate,
                "inconclusiveReal": score.inconclusive_real,
                "inconclusiveScreen": score.inconclusive_screen,
                "flaggedReal": score.flagged_real,
                "flaggedScreen": score.flagged_screen,
                "missedScreen": score.missed_screen,
                "confusionMatrix": confusion_dict(score.confusion),
            }
            for name, score in evaluation.signals.items()
        },
    }


def as_text(evaluation: LivenessEvaluation) -> str:
    lines = [
        "Liveness evaluation",
        f"cases: {evaluation.cases} (real={evaluation.real}, screen={evaluation.screen})",
        "",
        f"{'signal':<22} {'precision':>9} {'recall':>7} {'inconclusive':>13} "
        f"{'flagged(real)':>14} {'flagged(screen)':>16}",
    ]
    for name, score in evaluation.signals.items():
        lines.append(
            f"{name:<22} {format_metric(score.precision):>9} "
            f"{format_metric(score.recall):>7} {score.inconclusive_rate:>13.3f} "
            f"{score.flagged_real:>14} {score.flagged_screen:>16}"
        )
    combined = evaluation.signals["combined"]
    lines.extend(
        [
            "",
            "Combined confusion matrix (rows=expected, columns=verdict)",
            f"{'expected \\ verdict':<22}"
            + "".join(label.rjust(14) for label in combined.confusion.columns),
        ]
    )
    for label, row in zip(combined.confusion.rows, combined.confusion.matrix, strict=True):
        lines.append(label.ljust(22) + "".join(str(value).rjust(14) for value in row))
    return "\n".join(lines)


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Evaluate liveness signals on derived-feature JSONL cases."
    )
    parser.add_argument("--cases", type=Path, required=True, help="JSONL file of feature cases")
    parser.add_argument("--out", type=Path, help="write the report to this file")
    parser.add_argument("--json", action="store_true", help="emit JSON")
    args = parser.parse_args(argv)
    try:
        cases_path = cast("Path", args.cases)
        out = cast("Path | None", args.out)
        json_flag = cast("bool", args.json)
        cases = load_cases(cases_path)
        evaluation = evaluate(cases)
    except EvalError as err:
        print(f"error: {err}", file=sys.stderr)
        return 1
    if json_flag:
        emit_json(as_dict(evaluation), out)
    else:
        emit_text(as_text(evaluation), out)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
