"""Feature extraction on small generated videos (no camera, no network)."""

import io
import json
import math
from collections.abc import Callable, Iterator, Sequence
from datetime import UTC, datetime

import av
import numpy as np
import numpy.typing as npt

from meridian_worker.blob import BlobNotFound
from meridian_worker.liveness import Context, assess_motion, assess_screen
from meridian_worker.media_features import (
    decode_video,
    gyro_series,
    motion_pair,
    screen_profile,
)

FPS = 30
CONTEXT = Context(
    distance_to_ward_m=100.0,
    captured_at=datetime(2027, 1, 16, 10, tzinfo=UTC),
    election_window=(datetime(2027, 1, 16, 7, tzinfo=UTC), datetime(2027, 1, 16, 18, tzinfo=UTC)),
    clock_jump_ms=0.0,
)
SIZE = 64

Frame = npt.NDArray[np.uint8]


def encode(frames: int, draw: Callable[[int], Frame]) -> bytes:
    """A short WebM (VP8) like the phone records, from one frame drawer."""
    out = io.BytesIO()
    with av.open(out, mode="w", format="webm") as container:
        stream = container.add_stream("libvpx", rate=FPS)
        stream.codec_context.width = SIZE
        stream.codec_context.height = SIZE
        stream.codec_context.pix_fmt = "yuv420p"
        stream.codec_context.bit_rate = 2_000_000
        for index in range(frames):
            image = av.VideoFrame.from_ndarray(draw(index), format="gray")
            for packet in stream.encode(image):
                container.mux(packet)
        for packet in stream.encode(None):
            container.mux(packet)
    return out.getvalue()


def texture(seed: int) -> npt.NDArray[np.float64]:
    rng = np.random.default_rng(seed)
    return rng.uniform(40, 215, size=(SIZE * 3, SIZE * 3))


def screen_video() -> bytes:
    """A still picture whose brightness pulses at a steady 6 Hz, like a filmed screen."""
    base = texture(1)[:SIZE, :SIZE]

    def draw(i: int) -> Frame:
        pulse = 25 * math.sin(2 * math.pi * 6 * i / FPS)
        return np.clip(base + pulse, 0, 255).astype(np.uint8)

    return encode(120, draw)


def live_video() -> bytes:
    """A scene that drifts and changes brightness irregularly, like real footage."""
    scene = texture(2)
    steps = np.random.default_rng(3).uniform(-6, 6, size=119)
    walk = [0.0, *np.cumsum(steps).tolist()]

    def draw(i: int) -> Frame:
        x = 40 + i // 3
        return np.clip(scene[20 : 20 + SIZE, x : x + SIZE] + walk[i], 0, 255).astype(np.uint8)

    return encode(120, draw)


def panning_video(speeds: Sequence[float]) -> bytes:
    """The camera pans across a texture at one speed (pixels/frame) per tenth of a second."""
    scene = texture(4)
    offsets = [0.0]
    for i in range(1, len(speeds) * 3):
        offsets.append(offsets[-1] + speeds[i // 3])

    def draw(i: int) -> Frame:
        x = int(offsets[i]) % (SIZE * 2)
        return scene[SIZE : SIZE * 2, x : x + SIZE].astype(np.uint8)

    return encode(len(speeds) * 3, draw)


def sensor_log(speeds: Sequence[float]) -> bytes:
    """The phone's format: chunks of 10 Hz samples, plus a location this code must ignore."""
    samples = [{"t": i * 100, "a": [0, 0, 9.8], "r": [s * 10, 0, 0]} for i, s in enumerate(speeds)]
    location = {"lat": 6.5, "lng": 3.35, "accuracyM": 8, "capturedAt": "2027-01-16T10:00:00Z"}
    return json.dumps(
        {"version": 1, "motion": [samples[:20], samples[20:]], "location": location}
    ).encode()


def test_a_steady_flicker_is_flagged_as_a_screen() -> None:
    video = decode_video(screen_video())
    assert video is not None
    signal = assess_screen(screen_profile(video))
    assert signal.verdict == "flag", signal.detail


def test_an_irregular_live_scene_passes() -> None:
    video = decode_video(live_video())
    assert video is not None
    signal = assess_screen(screen_profile(video))
    assert signal.verdict == "pass", signal.detail


def test_frame_motion_that_follows_the_gyroscope_passes() -> None:
    speeds = [0, 0, 1, 3, 5, 6, 4, 2, 0, 0, 0, 2, 5, 7, 7, 4, 1, 0, 0, 0] * 2
    video = decode_video(panning_video(speeds))
    gyro = gyro_series(sensor_log(speeds))
    assert video is not None
    assert gyro is not None
    pair = motion_pair(video, gyro)
    assert pair is not None
    signal = assess_motion(pair.motion_energy, pair.gyro_magnitude)
    assert signal.verdict == "pass", signal.detail


def test_frame_motion_against_the_gyroscope_is_flagged() -> None:
    speeds = [0, 0, 1, 3, 5, 6, 4, 2, 0, 0, 0, 2, 5, 7, 7, 4, 1, 0, 0, 0] * 2
    opposite = [7 - s for s in speeds]
    video = decode_video(panning_video(speeds))
    gyro = gyro_series(sensor_log(opposite))
    assert video is not None
    assert gyro is not None
    pair = motion_pair(video, gyro)
    assert pair is not None
    assert assess_motion(pair.motion_energy, pair.gyro_magnitude).verdict == "flag"


def test_undecodable_media_is_none_not_a_pass() -> None:
    assert decode_video(b"not a video") is None
    assert decode_video(b"") is None


def test_gyro_reads_motion_only_and_skips_bad_samples() -> None:
    log = {
        "version": 1,
        "motion": [[{"t": 0, "r": [3, 4, 0]}, {"t": 100, "r": None}, {"t": 200, "r": [0, 0, 1]}]],
        "location": {"lat": 6.5, "lng": 3.35},
    }
    gyro = gyro_series(json.dumps(log).encode())
    assert gyro is not None
    times, speed = gyro
    assert times.tolist() == [0.0, 0.2]
    assert speed.tolist() == [5.0, 1.0]
    assert gyro_series(b"{}") is None
    assert gyro_series(b"not json") is None


def test_the_handler_reads_the_video_and_sensor_log_from_storage() -> None:
    from meridian_worker.handlers.analyse_report import AnalyseReportSpec, MediaFeatureProvider
    from meridian_worker.liveness import analyse

    speeds = [0, 0, 1, 3, 5, 6, 4, 2, 0, 0, 0, 2, 5, 7, 7, 4, 1, 0, 0, 0] * 2
    blobs = {"media": panning_video(speeds), "sensors": sensor_log(speeds)}

    class Reader:
        def iter_blob(self, blob_key: str) -> Iterator[bytes]:
            yield blobs[blob_key]

    spec = AnalyseReportSpec(
        report_id="00000000-0000-4000-8000-000000000001",
        capture_type="video",
        media_blob_key="media",
        media_mime_type="video/webm",
        voice_note=None,
        sensor_log_blob_key="sensors",
        keyframe_blob_keys=(),
        note=None,
        transcript=None,
        observer_type=None,
        context=CONTEXT,
    )
    signals = {
        s["name"]: s["verdict"]
        for s in analyse(MediaFeatureProvider(Reader()).extract(spec))["signals"]
    }
    assert signals["motion_consistency"] == "pass"
    assert signals["screen_artefacts"] in ("pass", "inconclusive")


def test_a_photo_or_missing_video_stays_inconclusive() -> None:
    from meridian_worker.handlers.analyse_report import AnalyseReportSpec, MediaFeatureProvider
    from meridian_worker.liveness import analyse

    class Empty:
        def iter_blob(self, blob_key: str) -> Iterator[bytes]:
            raise BlobNotFound(blob_key)

    for capture in ("photo", "video"):
        spec = AnalyseReportSpec(
            report_id="00000000-0000-4000-8000-000000000002",
            capture_type=capture,
            media_blob_key="missing",
            media_mime_type="video/webm",
            voice_note=None,
            sensor_log_blob_key=None,
            keyframe_blob_keys=(),
            note=None,
            transcript=None,
            observer_type=None,
            context=CONTEXT,
        )
        signals = {
            s["name"]: s["verdict"]
            for s in analyse(MediaFeatureProvider(Empty()).extract(spec))["signals"]
        }
        assert signals["motion_consistency"] == "inconclusive"
        assert signals["screen_artefacts"] == "inconclusive"
