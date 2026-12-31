"""analyse_report: liveness, transcription and incident classification.

The payload is strict and deliberately excludes exact GPS and observer
pseudonyms. It carries a coarse ``distanceToWardM`` for the context check, plus
the report content needed by the classifier. Notes and transcripts are content:
never log either string.

The handler writes ``liveness`` and ``classifier`` back to the incidents read
model. A missing report row is transient (ingest has not clustered it yet), so
the queue retries with backoff.
"""

from __future__ import annotations

import logging
import math
import uuid
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import datetime
from typing import Any, Protocol, cast

from ..blob import BlobNotFound, BlobReader
from ..blob import from_env as blob_from_env
from ..classifier import (
    INCIDENT_TYPES,
    Classifier,
    ClassifierInput,
    validate_result,
)
from ..classifier import (
    from_env as classifier_from_env,
)
from ..liveness import Context, LivenessFeatures, analyse
from ..log import fields
from ..media_features import decode_video, gyro_series, motion_pair, screen_profile
from ..report_writer import ReportWriter
from ..report_writer import from_env as writer_from_env
from ..transcribe import Transcriber, TranscriberError
from ..transcribe import from_env as transcriber_from_env


class InvalidPayload(ValueError):
    """The queued payload does not match the analyse_report contract."""


@dataclass(frozen=True, slots=True)
class AnalyseReportSpec:
    report_id: str
    capture_type: str
    media_blob_key: str
    media_mime_type: str
    voice_note: tuple[str, str] | None
    sensor_log_blob_key: str | None
    keyframe_blob_keys: tuple[str, ...]
    note: str | None
    transcript: str | None
    observer_type: str | None
    context: Context


class FeatureProvider(Protocol):
    def extract(self, spec: AnalyseReportSpec) -> LivenessFeatures:
        """Return derived features; missing ones stay None and become inconclusive."""
        ...


class ContextOnlyFeatureProvider:
    """Context checks only; motion and screen stay inconclusive."""

    def extract(self, spec: AnalyseReportSpec) -> LivenessFeatures:
        return LivenessFeatures(context=spec.context)


class MediaFeatureProvider:
    """Reads the video and the sensor log's motion samples (never its location)."""

    def __init__(self, reader: BlobReader) -> None:
        self._reader = reader

    def extract(self, spec: AnalyseReportSpec) -> LivenessFeatures:
        if spec.capture_type != "video":
            return LivenessFeatures(context=spec.context)
        video = decode_video(self._fetch(spec.media_blob_key) or b"")
        if video is None:
            return LivenessFeatures(context=spec.context)
        pair = None
        if spec.sensor_log_blob_key is not None:
            gyro = gyro_series(self._fetch(spec.sensor_log_blob_key) or b"")
            pair = motion_pair(video, gyro) if gyro is not None else None
        return LivenessFeatures(
            context=spec.context,
            motion_energy=pair.motion_energy if pair else None,
            gyro_magnitude=pair.gyro_magnitude if pair else None,
            luminance_profile=screen_profile(video),
        )

    def _fetch(self, blob_key: str) -> bytes | None:
        try:
            return _read(self._reader, blob_key)
        except BlobNotFound:
            return None


def _object(value: object, label: str) -> dict[str, Any]:
    if not isinstance(value, dict):
        raise InvalidPayload(f"{label} must be an object")
    return cast("dict[str, Any]", value)


def _reject_unknown(obj: dict[str, Any], allowed: Sequence[str], label: str) -> None:
    if any(key not in allowed for key in obj):
        raise InvalidPayload(f"{label} has an unknown field")


def _string(obj: dict[str, Any], key: str, label: str, max_length: int = 1024) -> str:
    value = obj.get(key)
    if not isinstance(value, str) or value == "":
        raise InvalidPayload(f"{label}.{key} must be a non-empty string")
    if len(value) > max_length:
        raise InvalidPayload(f"{label}.{key} is too long")
    return value


def _optional_string(
    obj: dict[str, Any],
    key: str,
    label: str,
    max_length: int,
    *,
    non_empty: bool = False,
) -> str | None:
    if key not in obj or obj[key] is None:
        return None
    value = obj[key]
    if not isinstance(value, str):
        raise InvalidPayload(f"{label}.{key} must be a string")
    if non_empty and value == "":
        raise InvalidPayload(f"{label}.{key} must be a non-empty string")
    if len(value) > max_length:
        raise InvalidPayload(f"{label}.{key} is too long")
    return value


def _number(obj: dict[str, Any], key: str, label: str, *, nonnegative: bool = False) -> float:
    value = obj.get(key)
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise InvalidPayload(f"{label}.{key} must be a number")
    result = float(value)
    if not math.isfinite(result) or (nonnegative and result < 0):
        raise InvalidPayload(f"{label}.{key} is out of range")
    return result


def _optional_number(
    obj: dict[str, Any], key: str, label: str, *, nonnegative: bool = False
) -> float | None:
    if key not in obj:
        raise InvalidPayload(f"{label}.{key} is required")
    if obj[key] is None:
        return None
    return _number(obj, key, label, nonnegative=nonnegative)


def _datetime(obj: dict[str, Any], key: str, label: str) -> datetime:
    value = obj.get(key)
    if not isinstance(value, str):
        raise InvalidPayload(f"{label}.{key} must be an ISO datetime")
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError as err:
        raise InvalidPayload(f"{label}.{key} must be an ISO datetime") from err
    if parsed.tzinfo is None:
        raise InvalidPayload(f"{label}.{key} must include a UTC offset")
    return parsed


def _context(raw: object) -> Context:
    obj = _object(raw, "context")
    _reject_unknown(
        obj,
        ("distanceToWardM", "capturedAt", "electionWindow", "clockJumpMs"),
        "context",
    )
    window = _object(obj.get("electionWindow"), "context.electionWindow")
    _reject_unknown(window, ("start", "end"), "context.electionWindow")
    start = _datetime(window, "start", "context.electionWindow")
    end = _datetime(window, "end", "context.electionWindow")
    if end < start:
        raise InvalidPayload("context.electionWindow.end must not precede start")
    return Context(
        distance_to_ward_m=_optional_number(obj, "distanceToWardM", "context", nonnegative=True),
        captured_at=_datetime(obj, "capturedAt", "context"),
        election_window=(start, end),
        clock_jump_ms=_number(obj, "clockJumpMs", "context", nonnegative=True),
    )


def _keyframes(obj: dict[str, Any]) -> tuple[str, ...]:
    raw = obj.get("keyframeBlobKeys")
    if raw is None:
        return ()
    if not isinstance(raw, list):
        raise InvalidPayload("keyframeBlobKeys must be an array")
    values = cast("list[object]", raw)
    if len(values) > 8:
        raise InvalidPayload("keyframeBlobKeys has too many entries")
    keys: list[str] = []
    for position, value in enumerate(values):
        if not isinstance(value, str) or value == "" or len(value) > 1024:
            raise InvalidPayload(f"keyframeBlobKeys[{position}] must be a blob key")
        keys.append(value)
    return tuple(keys)


def _voice_note(obj: dict[str, Any]) -> tuple[str, str] | None:
    raw = obj.get("voiceNote")
    if raw is None:
        return None
    note = _object(raw, "voiceNote")
    _reject_unknown(note, ("blobKey", "mimeType"), "voiceNote")
    return (
        _string(note, "blobKey", "voiceNote"),
        _string(note, "mimeType", "voiceNote", max_length=255),
    )


def parse_payload(payload: dict[str, Any]) -> AnalyseReportSpec:
    _reject_unknown(
        payload,
        (
            "reportId",
            "captureType",
            "media",
            "voiceNote",
            "sensorLogBlobKey",
            "keyframeBlobKeys",
            "note",
            "transcript",
            "observerType",
            "context",
        ),
        "payload",
    )
    report_id = _string(payload, "reportId", "payload", max_length=64)
    try:
        report_id = str(uuid.UUID(report_id))
    except ValueError as err:
        raise InvalidPayload("payload.reportId must be a UUID") from err

    capture_type = _string(payload, "captureType", "payload", max_length=16)
    if capture_type not in ("photo", "video"):
        raise InvalidPayload("payload.captureType must be photo or video")

    media = _object(payload.get("media"), "media")
    _reject_unknown(media, ("blobKey", "mimeType"), "media")
    media_blob_key = _string(media, "blobKey", "media")
    media_mime_type = _string(media, "mimeType", "media", max_length=255)

    if "observerType" not in payload:
        raise InvalidPayload("payload.observerType is required")
    observer = payload["observerType"]
    if observer is not None and (not isinstance(observer, str) or observer not in INCIDENT_TYPES):
        raise InvalidPayload("payload.observerType is not a known incident type")

    return AnalyseReportSpec(
        report_id=report_id,
        capture_type=capture_type,
        media_blob_key=media_blob_key,
        media_mime_type=media_mime_type,
        voice_note=_voice_note(payload),
        sensor_log_blob_key=_optional_string(
            payload, "sensorLogBlobKey", "payload", max_length=1024, non_empty=True
        ),
        keyframe_blob_keys=_keyframes(payload),
        note=_optional_string(payload, "note", "payload", max_length=4000),
        transcript=_optional_string(payload, "transcript", "payload", max_length=20_000),
        observer_type=observer,
        context=_context(payload.get("context")),
    )


def _read(reader: BlobReader, blob_key: str) -> bytes:
    return b"".join(reader.iter_blob(blob_key))


def analyse_report(
    payload: dict[str, Any],
    *,
    features: FeatureProvider | None = None,
    transcriber: Transcriber | None = None,
    classifier: Classifier | None = None,
    writer: ReportWriter | None = None,
    reader: BlobReader | None = None,
) -> dict[str, Any]:
    """Handler entry point. Every dependency is injectable for tests."""
    spec = parse_payload(payload)
    transcript = spec.transcript

    if transcript is None:
        active_transcriber = transcriber if transcriber is not None else transcriber_from_env()
        if active_transcriber is not None:
            source = spec.voice_note
            if source is None and spec.capture_type == "video":
                source = (spec.media_blob_key, spec.media_mime_type)
            if source is not None:
                active_reader = reader if reader is not None else blob_from_env()
                try:
                    transcript = active_transcriber.transcribe(
                        _read(active_reader, source[0]),
                        source[1],
                    )
                except TranscriberError as err:
                    # A hosted service being down shouldn't hold up the checks.
                    logging.getLogger("meridian").warning(
                        "transcription skipped", extra=fields(reason=str(err))
                    )

    keyframes: tuple[bytes, ...] = ()
    if spec.keyframe_blob_keys:
        active_reader = reader if reader is not None else blob_from_env()
        keyframes = tuple(_read(active_reader, key) for key in spec.keyframe_blob_keys)

    if features is not None:
        active_features: FeatureProvider = features
    else:
        active_features = MediaFeatureProvider(reader if reader is not None else blob_from_env())
    liveness_result = analyse(active_features.extract(spec))

    active_classifier = classifier if classifier is not None else classifier_from_env()
    classifier_result = validate_result(
        active_classifier.classify(
            ClassifierInput(
                note=spec.note,
                transcript=transcript,
                observer_type=spec.observer_type,
                keyframes=keyframes,
            )
        )
    )

    active_writer = writer if writer is not None else writer_from_env()
    written = active_writer.write(spec.report_id, liveness_result, classifier_result)
    return {
        "liveness": liveness_result,
        "classifier": classifier_result,
        "transcribed": transcript is not None,
        "writtenBack": written,
    }
