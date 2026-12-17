"""Turn a recorded video and its sensor log into the series ``liveness`` reads.

* ``motion_energy``: how much each frame differs from the one before, sampled
  at the gyroscope's timestamps so the two series line up in time;
* ``gyro_magnitude``: the phone's rotation speed (deg/s) from the sensor log;
* ``luminance_profile``: mean brightness of consecutive frames with slow
  changes (exposure, clouds) removed. A filmed screen beats against the
  camera's frame rate and leaves a steady rhythm; a live scene doesn't.

The sensor log also holds the observer's GPS fix. Only ``motion`` is read here;
the location is never parsed into a value, used or logged.

Anything that can't be decoded becomes ``None``, which ``liveness`` reports as
inconclusive. Nothing here passes a check on missing data.
"""

from __future__ import annotations

import io
import json
import math
from dataclasses import dataclass
from typing import Any, cast

import av
import av.error  # pyright: ignore[reportMissingModuleSource]
import numpy as np
import numpy.typing as npt

from .liveness import MAX_SCREEN_SAMPLES

# Downscaled width for analysis; enough to see motion and brightness, cheap to decode.
ANALYSIS_WIDTH = 96
# Recordings longer than this are only analysed up to this point.
MAX_SECONDS = 60.0
# Moving-average window (frames) taken off the brightness series: removes exposure
# drift so only quick, regular changes remain.
DETREND_WINDOW = 9

FloatArray = npt.NDArray[np.float64]


@dataclass(frozen=True, slots=True)
class VideoSeries:
    """Per-frame values from the start of the recording."""

    times: FloatArray  # seconds
    luminance: FloatArray  # 0..1
    motion: FloatArray  # mean absolute change from the previous frame, 0..1


def decode_video(data: bytes, *, max_seconds: float = MAX_SECONDS) -> VideoSeries | None:
    """Brightness and frame-to-frame change for each frame, or None if undecodable."""
    times: list[float] = []
    luminance: list[float] = []
    motion: list[float] = []
    previous: FloatArray | None = None
    try:
        with av.open(io.BytesIO(data), mode="r") as container:
            if not container.streams.video:
                return None
            stream = container.streams.video[0]
            stream.codec_context.thread_type = "AUTO"
            for index, frame in enumerate(container.decode(stream)):
                seconds = float(frame.time) if frame.time is not None else index / 30.0
                if seconds > max_seconds:
                    break
                height = max(2, round(frame.height * ANALYSIS_WIDTH / max(frame.width, 1)))
                small = frame.reformat(width=ANALYSIS_WIDTH, height=height, format="gray")
                pixels = small.to_ndarray().astype(np.float64) / 255.0
                times.append(seconds)
                luminance.append(float(pixels.mean()))
                motion.append(0.0 if previous is None else float(np.abs(pixels - previous).mean()))
                previous = pixels
    except (av.error.FFmpegError, ValueError, OSError):
        return None
    if len(times) < 2:
        return None
    # The first frame has nothing to differ from; give it the second frame's value.
    motion[0] = motion[1]
    return VideoSeries(
        times=np.asarray(times, dtype=np.float64),
        luminance=np.asarray(luminance, dtype=np.float64),
        motion=np.asarray(motion, dtype=np.float64),
    )


def gyro_series(sensor_log: bytes) -> tuple[FloatArray, FloatArray] | None:
    """(seconds, rotation speed in deg/s) from the phone's sensor log, or None."""
    try:
        raw: object = json.loads(sensor_log)
    except (ValueError, UnicodeDecodeError):
        return None
    if not isinstance(raw, dict):
        return None
    chunks = cast("dict[str, Any]", raw).get("motion")
    if not isinstance(chunks, list):
        return None
    points: list[tuple[float, float]] = []
    for chunk in cast("list[object]", chunks):
        if not isinstance(chunk, list):
            return None
        for sample in cast("list[object]", chunk):
            point = _gyro_point(sample)
            if point is not None:
                points.append(point)
    if len(points) < 2:
        return None
    points.sort()
    times = np.asarray([p[0] for p in points], dtype=np.float64)
    speed = np.asarray([p[1] for p in points], dtype=np.float64)
    return times, speed


def _gyro_point(sample: object) -> tuple[float, float] | None:
    if not isinstance(sample, dict):
        return None
    fields = cast("dict[str, Any]", sample)
    t, rate = fields.get("t"), fields.get("r")
    if isinstance(t, bool) or not isinstance(t, (int, float)) or not isinstance(rate, list):
        return None
    axes = cast("list[object]", rate)
    if len(axes) != 3 or not all(
        isinstance(v, (int, float)) and not isinstance(v, bool) for v in axes
    ):
        return None
    values = [float(cast("float", v)) for v in axes]
    if not all(math.isfinite(v) for v in values) or not math.isfinite(t):
        return None
    return float(t) / 1000.0, math.sqrt(sum(v * v for v in values))


def motion_at(video: VideoSeries, times: FloatArray) -> FloatArray:
    """Frame motion at the given times, for the stretch both recordings cover."""
    return np.interp(times, video.times, video.motion)


def screen_profile(video: VideoSeries) -> tuple[float, ...] | None:
    """Detrended brightness for a window of consecutive frames from the middle."""
    count = len(video.luminance)
    if count < DETREND_WINDOW * 2:
        return None
    window = min(count, MAX_SCREEN_SAMPLES)
    start = (count - window) // 2
    series = video.luminance[start : start + window]
    kernel = np.ones(DETREND_WINDOW, dtype=np.float64) / DETREND_WINDOW
    padded = np.pad(series, DETREND_WINDOW // 2, mode="edge")
    trend = np.convolve(padded, kernel, mode="valid")
    return tuple(float(v) for v in series - trend)


@dataclass(frozen=True, slots=True)
class MotionPair:
    motion_energy: tuple[float, ...]
    gyro_magnitude: tuple[float, ...]


def motion_pair(video: VideoSeries, gyro: tuple[FloatArray, FloatArray]) -> MotionPair | None:
    """Gyro samples inside the video's time span, and the frame motion at those moments."""
    times, speed = gyro
    inside = (times >= video.times[0]) & (times <= video.times[-1])
    if int(inside.sum()) < 2:
        return None
    at = times[inside]
    return MotionPair(
        motion_energy=tuple(float(v) for v in motion_at(video, at)),
        gyro_magnitude=tuple(float(v) for v in speed[inside]),
    )
