"""Shared helpers for the offline evaluation scripts.

The scripts read JSONL cases and print aggregate metrics only; they never print
note or transcript text. Input parsing is deliberately strict so a typo in a
label or feature name fails loudly instead of silently skewing the numbers.
"""

from __future__ import annotations

import json
import math
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path
from typing import Any, cast


class EvalError(ValueError):
    """The evaluation input or arguments are invalid."""


def read_jsonl(path: Path) -> list[dict[str, Any]]:
    try:
        text = path.read_text(encoding="utf-8")
    except OSError as err:
        raise EvalError(f"cannot read {path}") from err
    rows: list[dict[str, Any]] = []
    for number, line in enumerate(text.splitlines(), start=1):
        stripped = line.strip()
        if not stripped or stripped.startswith("#"):
            continue
        try:
            decoded: Any = json.loads(stripped)
        except json.JSONDecodeError as err:
            raise EvalError(f"{path}:{number}: invalid JSON") from err
        if not isinstance(decoded, dict):
            raise EvalError(f"{path}:{number}: each line must be a JSON object")
        rows.append(cast("dict[str, Any]", decoded))
    if not rows:
        raise EvalError(f"{path} has no cases")
    return rows


def object_field(value: object, label: str) -> dict[str, Any]:
    if not isinstance(value, dict):
        raise EvalError(f"{label} must be an object")
    return cast("dict[str, Any]", value)


def reject_unknown(obj: dict[str, Any], allowed: Sequence[str], label: str) -> None:
    if any(key not in allowed for key in obj):
        raise EvalError(f"{label} has an unknown field")


def optional_string(obj: dict[str, Any], key: str, label: str, *, max_length: int) -> str | None:
    if key not in obj or obj[key] is None:
        return None
    value = obj[key]
    if not isinstance(value, str):
        raise EvalError(f"{label}.{key} must be a string")
    if len(value) > max_length:
        raise EvalError(f"{label}.{key} is too long")
    return value


def required_string(obj: dict[str, Any], key: str, label: str, *, max_length: int) -> str:
    value = obj.get(key)
    if not isinstance(value, str) or value == "":
        raise EvalError(f"{label}.{key} must be a non-empty string")
    if len(value) > max_length:
        raise EvalError(f"{label}.{key} is too long")
    return value


def optional_number(
    obj: dict[str, Any], key: str, label: str, *, nonnegative: bool = False
) -> float | None:
    if key not in obj or obj[key] is None:
        return None
    return number(obj[key], f"{label}.{key}", nonnegative=nonnegative)


def number(value: object, label: str, *, nonnegative: bool = False) -> float:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise EvalError(f"{label} must be a number")
    result = float(value)
    if not math.isfinite(result) or (nonnegative and result < 0):
        raise EvalError(f"{label} is out of range")
    return result


def number_sequence(obj: dict[str, Any], key: str, label: str) -> tuple[float, ...] | None:
    value = obj.get(key)
    if value is None:
        return None
    if not isinstance(value, list):
        raise EvalError(f"{label}.{key} must be an array or null")
    items = cast("list[object]", value)
    return tuple(number(item, f"{label}.{key}[{index}]") for index, item in enumerate(items))


def datetime_value(obj: dict[str, Any], key: str, label: str) -> datetime:
    value = obj.get(key)
    if not isinstance(value, str):
        raise EvalError(f"{label}.{key} must be an ISO datetime")
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError as err:
        raise EvalError(f"{label}.{key} must be an ISO datetime") from err
    if parsed.tzinfo is None:
        raise EvalError(f"{label}.{key} must include a UTC offset")
    return parsed


@dataclass(frozen=True, slots=True)
class Confusion:
    rows: tuple[str, ...]
    columns: tuple[str, ...]
    matrix: tuple[tuple[int, ...], ...]

    def count(self, row: str, column: str) -> int:
        row_index = self.rows.index(row)
        column_index = self.columns.index(column)
        return self.matrix[row_index][column_index]


def confusion_matrix(
    expected: Sequence[str],
    predicted: Sequence[str],
    rows: Sequence[str],
    columns: Sequence[str],
) -> Confusion:
    if len(expected) != len(predicted):
        raise EvalError("expected and predicted lengths differ")
    row_index = {label: index for index, label in enumerate(rows)}
    column_index = {label: index for index, label in enumerate(columns)}
    matrix = [[0 for _ in columns] for _ in rows]
    for truth, guess in zip(expected, predicted, strict=True):
        if truth not in row_index or guess not in column_index:
            raise EvalError("confusion matrix received an unknown label")
        matrix[row_index[truth]][column_index[guess]] += 1
    return Confusion(tuple(rows), tuple(columns), tuple(tuple(row) for row in matrix))


@dataclass(frozen=True, slots=True)
class ClassScore:
    precision: float
    recall: float
    f1: float
    support: int


def class_scores(confusion: Confusion) -> dict[str, ClassScore]:
    if confusion.rows != confusion.columns:
        raise EvalError("class scores need square, aligned labels")
    scores: dict[str, ClassScore] = {}
    for index, label in enumerate(confusion.rows):
        true_positive = confusion.matrix[index][index]
        support = sum(confusion.matrix[index])
        predicted = sum(confusion.matrix[row][index] for row in range(len(confusion.rows)))
        precision = true_positive / predicted if predicted else 0.0
        recall = true_positive / support if support else 0.0
        f1 = 2.0 * precision * recall / (precision + recall) if precision + recall else 0.0
        scores[label] = ClassScore(precision, recall, f1, support)
    return scores


def macro_f1(scores: dict[str, ClassScore]) -> float:
    values = [score.f1 for score in scores.values() if score.support > 0]
    return sum(values) / len(values) if values else 0.0


@dataclass(frozen=True, slots=True)
class DetectionScore:
    precision: float | None
    recall: float | None
    inconclusive_rate: float
    inconclusive_real: float
    inconclusive_screen: float
    flagged_real: int
    flagged_screen: int
    missed_screen: int
    confusion: Confusion


def detection_metrics(expected: Sequence[str], verdicts: Sequence[str]) -> DetectionScore:
    confusion = confusion_matrix(
        expected,
        verdicts,
        ("real", "screen"),
        ("pass", "flag", "inconclusive"),
    )
    real_total = sum(confusion.matrix[0])
    screen_total = sum(confusion.matrix[1])
    total = real_total + screen_total
    flagged_real = confusion.count("real", "flag")
    flagged_screen = confusion.count("screen", "flag")
    missed_screen = screen_total - flagged_screen
    precision = (
        flagged_screen / (flagged_screen + flagged_real) if flagged_screen + flagged_real else None
    )
    recall = flagged_screen / (flagged_screen + missed_screen) if screen_total else None
    return DetectionScore(
        precision=precision,
        recall=recall,
        inconclusive_rate=(
            sum(confusion.count(row, "inconclusive") for row in ("real", "screen")) / total
            if total
            else 0.0
        ),
        inconclusive_real=(
            confusion.count("real", "inconclusive") / real_total if real_total else 0.0
        ),
        inconclusive_screen=(
            confusion.count("screen", "inconclusive") / screen_total if screen_total else 0.0
        ),
        flagged_real=flagged_real,
        flagged_screen=flagged_screen,
        missed_screen=missed_screen,
        confusion=confusion,
    )


def confusion_dict(confusion: Confusion) -> dict[str, Any]:
    return {
        "rows": list(confusion.rows),
        "columns": list(confusion.columns),
        "matrix": [list(row) for row in confusion.matrix],
    }


def format_metric(value: float | None) -> str:
    return "n/a" if value is None else f"{value:.3f}"


def _write(text: str, out: Path) -> None:
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(text + "\n", encoding="utf-8")


def emit_text(text: str, out: Path | None) -> None:
    if out is None:
        print(text)
        return
    _write(text, out)


def emit_json(data: object, out: Path | None) -> None:
    text = json.dumps(data, indent=2)
    if out is None:
        print(text)
        return
    _write(text, out)
