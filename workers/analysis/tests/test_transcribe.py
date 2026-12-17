"""Hosted transcription tests use a fake transport; no network."""

import json

import pytest

from meridian_worker.transcribe import GroqTranscriber, TranscriberError, from_env


def test_groq_sends_the_recording_as_a_multipart_upload() -> None:
    sent: dict[str, object] = {}
    sent_headers: dict[str, str] = {}

    def transport(url: str, headers: dict[str, str], body: bytes) -> bytes:
        sent.update(url=url, body=body)
        sent_headers.update(headers)
        return json.dumps({"text": "  They are sharing money.  "}).encode()

    text = GroqTranscriber("gsk", transport=transport).transcribe(b"WEBM", "video/webm;codecs=vp8")
    assert text == "They are sharing money."
    assert sent["url"] == "https://api.groq.com/openai/v1/audio/transcriptions"
    assert sent_headers["authorization"] == "Bearer gsk"
    assert sent_headers["content-type"].startswith("multipart/form-data; boundary=")
    body = sent["body"]
    assert isinstance(body, bytes)
    assert b'filename="report.webm"' in body
    assert b"whisper-large-v3-turbo" in body
    assert b"WEBM" in body


def test_groq_skips_photos_and_reports_empty_speech_as_none() -> None:
    def transport(_u: str, _h: dict[str, str], _b: bytes) -> bytes:
        return json.dumps({"text": "   "}).encode()

    transcriber = GroqTranscriber("gsk", transport=transport)
    assert transcriber.transcribe(b"jpg", "image/jpeg") is None
    assert transcriber.transcribe(b"webm", "audio/webm") is None


def test_groq_bad_reply_is_an_error() -> None:
    def transport(_u: str, _h: dict[str, str], _b: bytes) -> bytes:
        return b"not json"

    with pytest.raises(TranscriberError):
        GroqTranscriber("gsk", transport=transport).transcribe(b"x", "video/webm")


def test_groq_is_chosen_from_env(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("TRANSCRIBER", "groq")
    monkeypatch.setenv("GROQ_API_KEY", "gsk")
    assert isinstance(from_env(), GroqTranscriber)
    monkeypatch.setenv("GROQ_API_KEY", "")
    with pytest.raises(RuntimeError):
        from_env()
