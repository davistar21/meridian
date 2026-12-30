"""Handler orchestration tests with injected dependencies. No Azure, DB or AI."""

from collections.abc import Iterator
from datetime import UTC, datetime
from typing import Any

import pytest

from meridian_worker.classifier import ClassifierInput
from meridian_worker.handlers.analyse_report import (
    AnalyseReportSpec,
    InvalidPayload,
    analyse_report,
    parse_payload,
)
from meridian_worker.liveness import Context, LivenessFeatures
from meridian_worker.report_writer import ReportNotClustered
from meridian_worker.transcribe import TranscriberError


class FakeReader:
    def __init__(self, blobs: dict[str, bytes]) -> None:
        self._blobs = blobs

    def iter_blob(self, blob_key: str) -> Iterator[bytes]:
        yield self._blobs[blob_key]


class FakeTranscriber:
    def __init__(self, text: str | None) -> None:
        self.text = text
        self.media: bytes | None = None
        self.mime_type: str | None = None

    def transcribe(self, media: bytes, mime_type: str) -> str | None:
        self.media = media
        self.mime_type = mime_type
        return self.text


class FixedClassifier:
    def __init__(self, result: dict[str, Any]) -> None:
        self.result = result
        self.item: ClassifierInput | None = None

    def classify(self, item: ClassifierInput) -> dict[str, Any]:
        self.item = item
        return self.result


class StaticFeatures:
    def __init__(self, features: LivenessFeatures) -> None:
        self.features = features
        self.spec: AnalyseReportSpec | None = None

    def extract(self, spec: AnalyseReportSpec) -> LivenessFeatures:
        self.spec = spec
        return self.features


class FakeWriter:
    def __init__(self, *, fail: bool = False) -> None:
        self.fail = fail
        self.calls: list[tuple[str, dict[str, Any], dict[str, Any]]] = []

    def write(
        self,
        report_id: str,
        liveness: dict[str, Any],
        classifier: dict[str, Any],
    ) -> bool:
        if self.fail:
            raise ReportNotClustered("not attached")
        self.calls.append((report_id, liveness, classifier))
        return True


def _context() -> Context:
    return Context(
        distance_to_ward_m=120.0,
        captured_at=datetime(2027, 1, 16, 10, tzinfo=UTC),
        election_window=(
            datetime(2027, 1, 16, 7, tzinfo=UTC),
            datetime(2027, 1, 16, 18, tzinfo=UTC),
        ),
        clock_jump_ms=100.0,
    )


def _payload() -> dict[str, Any]:
    return {
        "reportId": "00000000-0000-4000-8000-000000000001",
        "captureType": "photo",
        "media": {"blobKey": "demo/report.jpg", "mimeType": "image/jpeg"},
        "note": "They bribed voters.",
        "transcript": "A voice says they are paying people.",
        "observerType": "vote_buying",
        "context": {
            "distanceToWardM": 120.0,
            "capturedAt": "2027-01-16T10:00:00+00:00",
            "electionWindow": {
                "start": "2027-01-16T07:00:00+00:00",
                "end": "2027-01-16T18:00:00+00:00",
            },
            "clockJumpMs": 100.0,
        },
    }


def _classifier_result() -> dict[str, Any]:
    return {
        "provider": "mock",
        "type": "vote_buying",
        "confidence": 0.8,
        "reason": "test result",
    }


def test_handler_writes_results_and_uses_the_payload_transcript() -> None:
    writer = FakeWriter()
    classifier = FixedClassifier(_classifier_result())
    features = StaticFeatures(LivenessFeatures(context=_context()))

    result = analyse_report(
        _payload(),
        features=features,
        classifier=classifier,
        writer=writer,
    )

    assert result["writtenBack"] is True
    assert result["transcribed"] is True
    assert result["liveness"]["verdict"] == "inconclusive"
    assert result["classifier"] == _classifier_result()
    assert writer.calls[0][0] == "00000000-0000-4000-8000-000000000001"
    assert writer.calls[0][1] == result["liveness"]
    assert writer.calls[0][2] == _classifier_result()
    assert classifier.item is not None
    assert classifier.item.note == "They bribed voters."
    assert classifier.item.transcript == "A voice says they are paying people."
    assert features.spec is not None
    assert features.spec.report_id == "00000000-0000-4000-8000-000000000001"


def test_handler_transcribes_a_voice_note_when_there_is_no_transcript() -> None:
    payload = _payload()
    del payload["transcript"]
    payload["voiceNote"] = {"blobKey": "demo/voice.webm", "mimeType": "audio/webm"}
    transcriber = FakeTranscriber("spoken words")
    classifier = FixedClassifier(_classifier_result())
    writer = FakeWriter()
    reader = FakeReader({"demo/voice.webm": b"voice-bytes"})

    result = analyse_report(
        payload,
        features=StaticFeatures(LivenessFeatures(context=_context())),
        transcriber=transcriber,
        classifier=classifier,
        writer=writer,
        reader=reader,
    )

    assert result["transcribed"] is True
    assert transcriber.media == b"voice-bytes"
    assert transcriber.mime_type == "audio/webm"
    assert classifier.item is not None
    assert classifier.item.transcript == "spoken words"


def test_handler_does_not_transcribe_a_photo_without_a_voice_note() -> None:
    payload = _payload()
    del payload["transcript"]
    transcriber = FakeTranscriber("should not be called")
    classifier = FixedClassifier(_classifier_result())

    result = analyse_report(
        payload,
        features=StaticFeatures(LivenessFeatures(context=_context())),
        transcriber=transcriber,
        classifier=classifier,
        writer=FakeWriter(),
    )

    assert result["transcribed"] is False
    assert transcriber.media is None
    assert classifier.item is not None
    assert classifier.item.transcript is None


def test_handler_passes_keyframes_to_the_classifier() -> None:
    payload = _payload()
    payload["keyframeBlobKeys"] = ["keyframe-1", "keyframe-2"]
    classifier = FixedClassifier(_classifier_result())
    reader = FakeReader({"keyframe-1": b"one", "keyframe-2": b"two"})

    analyse_report(
        payload,
        features=StaticFeatures(LivenessFeatures(context=_context())),
        classifier=classifier,
        writer=FakeWriter(),
        reader=reader,
    )

    assert classifier.item is not None
    assert classifier.item.keyframes == (b"one", b"two")


def test_parser_rejects_exact_location_fields() -> None:
    payload = _payload()
    payload["location"] = {"lat": 6.5, "lng": 3.3}
    with pytest.raises(InvalidPayload, match="unknown field"):
        parse_payload(payload)


def test_parser_requires_context_and_observer_type() -> None:
    missing_context = _payload()
    del missing_context["context"]
    with pytest.raises(InvalidPayload):
        parse_payload(missing_context)

    missing_observer = _payload()
    del missing_observer["observerType"]
    with pytest.raises(InvalidPayload, match="observerType"):
        parse_payload(missing_observer)


def test_parser_rejects_an_empty_sensor_log_key() -> None:
    payload = _payload()
    payload["sensorLogBlobKey"] = ""
    with pytest.raises(InvalidPayload, match="sensorLogBlobKey"):
        parse_payload(payload)


def test_parser_normalises_the_report_id() -> None:
    payload = _payload()
    payload["reportId"] = "00000000-0000-4000-8000-00000000000A"
    spec = parse_payload(payload)
    assert spec.report_id == "00000000-0000-4000-8000-00000000000a"


def test_missing_incident_report_is_retried() -> None:
    with pytest.raises(ReportNotClustered):
        analyse_report(
            _payload(),
            features=StaticFeatures(LivenessFeatures(context=_context())),
            classifier=FixedClassifier(_classifier_result()),
            writer=FakeWriter(fail=True),
        )


class FailingTranscriber:
    def transcribe(self, media: bytes, mime_type: str) -> str | None:
        del media, mime_type
        raise TranscriberError("transcription failed with HTTP 503")


def test_handler_carries_on_without_a_transcript_when_transcription_fails() -> None:
    payload = _payload()
    del payload["transcript"]
    payload["voiceNote"] = {"blobKey": "demo/voice.webm", "mimeType": "audio/webm"}
    classifier = FixedClassifier(_classifier_result())

    result = analyse_report(
        payload,
        features=StaticFeatures(LivenessFeatures(context=_context())),
        transcriber=FailingTranscriber(),
        classifier=classifier,
        writer=FakeWriter(),
        reader=FakeReader({"demo/voice.webm": b"voice-bytes"}),
    )

    assert result["transcribed"] is False
    assert classifier.item is not None
    assert classifier.item.transcript is None
