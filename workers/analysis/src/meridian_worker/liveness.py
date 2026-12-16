"""Pure liveness signal maths.

The worker gets derived feature series from the media/sensor-log extractor and
one coarse context block from ingest. It never receives the report's exact GPS
point: only the computed distance from the ward centroid. This module is pure
so the three-state rules can be tested without Azure, OpenCV or a sensor log.

Signal policy:

* motion: frame-motion energy should correlate with gyroscope magnitude;
* screen: a strong periodic peak in the luminance profile suggests a filmed
  screen or a replay rather than a live scene;
* context: the capture should be inside the ward, inside the election window
  and have no large clock jump.

Every check returns ``pass``, ``flag`` or ``inconclusive``. A missing feature is
``inconclusive``, never ``pass``.
"""

from __future__ import annotations

import math
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import datetime
from typing import Any, Literal

Verdict = Literal["pass", "flag", "inconclusive"]
SignalName = Literal["motion_consistency", "screen_artefacts", "context"]

# A report this close to its ward centroid is treated as inside the ward.
INSIDE_WARD_M = 1_000.0
# Beyond this distance the report is not plausibly tied to that ward.
FAR_FROM_WARD_M = 3_000.0
# Wall clock may drift slightly from the monotonic sensor clock.
CLOCK_DRIFT_INCONCLUSIVE_MS = 500.0
CLOCK_JUMP_FLAG_MS = 2_000.0
MIN_MOTION_SAMPLES = 3
MIN_SCREEN_SAMPLES = 8
MAX_SCREEN_SAMPLES = 128
# Brightness (0..1) must swing by at least about one grey level (RMS) to judge.
# Below that, the rhythm is the video encoder's own refresh, not a screen.
MIN_SCREEN_RMS = 1.0 / 255.0


@dataclass(frozen=True, slots=True)
class Context:
    distance_to_ward_m: float | None
    captured_at: datetime
    election_window: tuple[datetime, datetime]
    clock_jump_ms: float


@dataclass(frozen=True, slots=True)
class LivenessFeatures:
    context: Context
    motion_energy: tuple[float, ...] | None = None
    gyro_magnitude: tuple[float, ...] | None = None
    luminance_profile: tuple[float, ...] | None = None


@dataclass(frozen=True, slots=True)
class Signal:
    name: SignalName
    verdict: Verdict
    score: float | None
    detail: str

    def as_dict(self) -> dict[str, Any]:
        return {
            "name": self.name,
            "verdict": self.verdict,
            "score": self.score,
            "detail": self.detail,
        }


def _clamp(value: float) -> float:
    return max(0.0, min(1.0, value))


def _resample(values: Sequence[float], target: int) -> list[float]:
    if target <= 0 or not values:
        return []
    if len(values) == target:
        return list(values)
    if target == 1 or len(values) == 1:
        return [values[0]] * target
    result: list[float] = []
    span = len(values) - 1
    for index in range(target):
        position = index * span / (target - 1)
        lower = int(position)
        upper = min(lower + 1, span)
        fraction = position - lower
        result.append(values[lower] * (1.0 - fraction) + values[upper] * fraction)
    return result


def _variance(values: Sequence[float]) -> float:
    if not values:
        return 0.0
    mean = sum(values) / len(values)
    return sum((value - mean) ** 2 for value in values) / len(values)


def _pearson(left: Sequence[float], right: Sequence[float]) -> float | None:
    if len(left) != len(right) or len(left) < 2:
        return None
    left_mean = sum(left) / len(left)
    right_mean = sum(right) / len(right)
    numerator = sum(
        (left_value - left_mean) * (right_value - right_mean)
        for left_value, right_value in zip(left, right, strict=True)
    )
    left_energy = sum((value - left_mean) ** 2 for value in left)
    right_energy = sum((value - right_mean) ** 2 for value in right)
    if left_energy <= 0.0 or right_energy <= 0.0:
        return None
    return numerator / math.sqrt(left_energy * right_energy)


def assess_motion(
    motion_energy: Sequence[float] | None,
    gyro_magnitude: Sequence[float] | None,
) -> Signal:
    """Correlate frame motion with device rotation."""
    if motion_energy is None or gyro_magnitude is None:
        return Signal(
            "motion_consistency",
            "inconclusive",
            None,
            "Motion or gyroscope features are unavailable.",
        )
    sample_count = min(len(motion_energy), len(gyro_magnitude), 240)
    if sample_count < MIN_MOTION_SAMPLES:
        return Signal(
            "motion_consistency",
            "inconclusive",
            None,
            "Too few motion or gyroscope samples.",
        )

    motion = _resample(motion_energy, sample_count)
    gyro = _resample(gyro_magnitude, sample_count)
    if _variance(motion) <= 0.0 or _variance(gyro) <= 0.0:
        return Signal(
            "motion_consistency",
            "inconclusive",
            None,
            "Motion or gyroscope signal is flat.",
        )

    correlation = _pearson(motion, gyro)
    if correlation is None:
        return Signal(
            "motion_consistency",
            "inconclusive",
            None,
            "Motion and gyroscope signals cannot be compared.",
        )

    score = _clamp((correlation + 1.0) / 2.0)
    if correlation >= 0.5:
        verdict: Verdict = "pass"
        detail = f"Motion follows gyroscope (r={correlation:.2f})."
    elif correlation <= -0.2:
        verdict = "flag"
        detail = f"Motion moves against gyroscope (r={correlation:.2f})."
    else:
        verdict = "inconclusive"
        detail = f"Motion and gyroscope are weakly related (r={correlation:.2f})."
    return Signal("motion_consistency", verdict, score, detail)


def _power_spectrum(values: Sequence[float]) -> list[float]:
    count = len(values)
    mean = sum(values) / count
    centered = [value - mean for value in values]
    powers: list[float] = []
    for frequency in range(1, count // 2 + 1):
        real = 0.0
        imaginary = 0.0
        for index, value in enumerate(centered):
            angle = 2.0 * math.pi * frequency * index / count
            real += value * math.cos(angle)
            imaginary -= value * math.sin(angle)
        powers.append(real * real + imaginary * imaginary)
    return powers


def assess_screen(luminance_profile: Sequence[float] | None) -> Signal:
    """Look for the strong periodic peak of a filmed screen."""
    if luminance_profile is None or len(luminance_profile) < MIN_SCREEN_SAMPLES:
        return Signal(
            "screen_artefacts",
            "inconclusive",
            None,
            "Luminance profile is unavailable or too short.",
        )
    samples = list(luminance_profile)
    if len(samples) > MAX_SCREEN_SAMPLES:
        samples = _resample(samples, MAX_SCREEN_SAMPLES)
    if _variance(samples) <= 0.0:
        return Signal(
            "screen_artefacts",
            "inconclusive",
            None,
            "Luminance profile is flat.",
        )
    rms = math.sqrt(_variance(samples))
    if rms < MIN_SCREEN_RMS:
        return Signal(
            "screen_artefacts",
            "inconclusive",
            None,
            f"Brightness barely changes ({rms * 255:.2f} grey levels); too little to judge.",
        )

    powers = _power_spectrum(samples)
    total = sum(powers)
    if total <= 0.0:
        return Signal(
            "screen_artefacts",
            "inconclusive",
            None,
            "Luminance profile has no usable spectrum.",
        )
    ratio = max(powers) / total
    score = _clamp(ratio)
    if ratio >= 0.35:
        verdict: Verdict = "flag"
        detail = f"Strong periodic screen pattern (peak ratio {ratio:.2f})."
    elif ratio <= 0.15:
        verdict = "pass"
        detail = f"No dominant screen periodicity (peak ratio {ratio:.2f})."
    else:
        verdict = "inconclusive"
        detail = f"Ambiguous screen periodicity (peak ratio {ratio:.2f})."
    return Signal("screen_artefacts", verdict, score, detail)


@dataclass(frozen=True, slots=True)
class _Check:
    ok: bool | None
    score: float | None
    detail: str


def _distance_check(distance_to_ward_m: float | None) -> _Check:
    if distance_to_ward_m is None:
        return _Check(None, None, "No GPS fix; ward proximity was not checked.")
    if distance_to_ward_m <= INSIDE_WARD_M:
        return _Check(True, 1.0, f"Capture is {distance_to_ward_m:.0f} m from the ward centroid.")
    if distance_to_ward_m <= FAR_FROM_WARD_M:
        return _Check(
            None,
            _clamp(1.0 - distance_to_ward_m / FAR_FROM_WARD_M),
            f"Capture is {distance_to_ward_m:.0f} m from the ward centroid.",
        )
    return _Check(
        False,
        0.0,
        f"Capture is {distance_to_ward_m:.0f} m from the ward centroid.",
    )


def _window_check(captured_at: datetime, start: datetime, end: datetime) -> _Check:
    if start <= captured_at <= end:
        return _Check(True, 1.0, "Capture time is inside the election window.")
    return _Check(False, 0.0, "Capture time is outside the election window.")


def _clock_check(clock_jump_ms: float) -> _Check:
    if clock_jump_ms <= CLOCK_DRIFT_INCONCLUSIVE_MS:
        return _Check(True, 1.0, f"Clock drift is {clock_jump_ms:.0f} ms.")
    if clock_jump_ms <= CLOCK_JUMP_FLAG_MS:
        return _Check(None, 0.5, f"Clock drift is {clock_jump_ms:.0f} ms.")
    return _Check(False, 0.0, f"Clock jump is {clock_jump_ms:.0f} ms.")


def assess_context(context: Context) -> Signal:
    """Check ward proximity, capture window and clock consistency."""
    window_start, window_end = context.election_window
    checks = (
        _distance_check(context.distance_to_ward_m),
        _window_check(context.captured_at, window_start, window_end),
        _clock_check(context.clock_jump_ms),
    )
    if any(check.ok is False for check in checks):
        verdict: Verdict = "flag"
    elif any(check.ok is None for check in checks):
        verdict = "inconclusive"
    else:
        verdict = "pass"

    scores = [check.score for check in checks if check.score is not None]
    score = sum(scores) / len(scores) if scores else None
    detail = " ".join(check.detail for check in checks)
    return Signal("context", verdict, score, detail)


def combine(signals: Sequence[Signal]) -> Verdict:
    """Overall verdict: any flag wins, then any inconclusive, else pass."""
    if any(signal.verdict == "flag" for signal in signals):
        return "flag"
    if any(signal.verdict == "inconclusive" for signal in signals):
        return "inconclusive"
    return "pass"


def analyse(features: LivenessFeatures) -> dict[str, Any]:
    """Return a core ``LivenessResult``-shaped dict."""
    signals = [
        assess_motion(features.motion_energy, features.gyro_magnitude),
        assess_screen(features.luminance_profile),
        assess_context(features.context),
    ]
    return {
        "verdict": combine(signals),
        "signals": [signal.as_dict() for signal in signals],
    }
