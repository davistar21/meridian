"""Pure tests for the liveness signal maths. No media, Azure or AI calls."""

import math
from datetime import UTC, datetime
from typing import Any, cast

from meridian_worker.liveness import (
    Context,
    LivenessFeatures,
    Signal,
    analyse,
    assess_context,
    assess_motion,
    assess_screen,
    combine,
)


def _context(
    *,
    distance: float | None = 100.0,
    captured_hour: int = 10,
    clock_jump_ms: float = 100.0,
) -> Context:
    return Context(
        distance_to_ward_m=distance,
        captured_at=datetime(2027, 1, 16, captured_hour, tzinfo=UTC),
        election_window=(
            datetime(2027, 1, 16, 7, tzinfo=UTC),
            datetime(2027, 1, 16, 18, tzinfo=UTC),
        ),
        clock_jump_ms=clock_jump_ms,
    )


def test_motion_passes_when_it_follows_the_gyroscope() -> None:
    signal = assess_motion([1.0, 2.0, 3.0, 4.0], [1.0, 2.0, 3.0, 4.0])
    assert signal.verdict == "pass"
    assert signal.score is not None
    assert signal.score > 0.9


def test_motion_flags_when_it_moves_against_the_gyroscope() -> None:
    signal = assess_motion([1.0, 2.0, 3.0, 4.0], [4.0, 3.0, 2.0, 1.0])
    assert signal.verdict == "flag"
    assert signal.score is not None
    assert signal.score < 0.1


def test_motion_is_inconclusive_without_a_varying_signal() -> None:
    assert assess_motion(None, [1.0, 2.0, 3.0]).verdict == "inconclusive"
    assert assess_motion([1.0, 1.0, 1.0], [1.0, 2.0, 3.0]).verdict == "inconclusive"
    assert assess_motion([1.0], [1.0]).verdict == "inconclusive"


def test_screen_flags_a_strong_periodic_pattern() -> None:
    samples = [math.sin(2.0 * math.pi * 4 * index / 128) for index in range(128)]
    signal = assess_screen(samples)
    assert signal.verdict == "flag"
    assert signal.score is not None
    assert signal.score > 0.9


def test_screen_is_inconclusive_on_a_flat_profile() -> None:
    signal = assess_screen([0.5] * 64)
    assert signal.verdict == "inconclusive"
    assert signal.score is None


def test_screen_is_inconclusive_when_brightness_barely_changes() -> None:
    # A rhythm of a fraction of a grey level is the encoder's refresh, not a screen.
    tiny = [0.5 + 0.0006 * math.sin(2.0 * math.pi * 4 * index / 128) for index in range(128)]
    signal = assess_screen(tiny)
    assert signal.verdict == "inconclusive"
    assert "barely changes" in signal.detail


def test_screen_is_inconclusive_with_too_few_samples() -> None:
    assert assess_screen([0.1, 0.2, 0.3]).verdict == "inconclusive"
    assert assess_screen(None).verdict == "inconclusive"


def test_context_passes_inside_ward_window_and_clock() -> None:
    signal = assess_context(_context())
    assert signal.verdict == "pass"
    assert signal.score is not None
    assert signal.score > 0.9


def test_context_flags_a_far_report() -> None:
    signal = assess_context(_context(distance=5_000.0))
    assert signal.verdict == "flag"
    assert "5000 m" in signal.detail


def test_context_flags_a_capture_outside_the_window() -> None:
    signal = assess_context(_context(captured_hour=23))
    assert signal.verdict == "flag"


def test_context_flags_a_large_clock_jump() -> None:
    signal = assess_context(_context(clock_jump_ms=5_000.0))
    assert signal.verdict == "flag"


def test_context_is_inconclusive_without_gps() -> None:
    signal = assess_context(_context(distance=None))
    assert signal.verdict == "inconclusive"
    assert "No GPS" in signal.detail


def test_combine_uses_flag_then_inconclusive_then_pass() -> None:
    passing = Signal("motion_consistency", "pass", 1.0, "ok")
    unknown = Signal("screen_artefacts", "inconclusive", None, "unknown")
    flagged = Signal("context", "flag", 0.0, "bad")
    assert combine([passing, passing]) == "pass"
    assert combine([passing, unknown]) == "inconclusive"
    assert combine([passing, unknown, flagged]) == "flag"


def test_analyse_returns_the_core_shape_and_keeps_missing_features_inconclusive() -> None:
    result = analyse(LivenessFeatures(context=_context()))
    assert result["verdict"] == "inconclusive"
    signals = cast("list[dict[str, Any]]", result["signals"])
    assert len(signals) == 3
    assert {str(signal["name"]) for signal in signals} == {
        "motion_consistency",
        "screen_artefacts",
        "context",
    }
    scores = [signal["score"] for signal in signals]
    assert all(score is None or 0.0 <= float(score) <= 1.0 for score in scores)
