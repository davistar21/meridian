"""Speech-to-text behind a seam.

Payload transcripts are used as-is. Otherwise ``TRANSCRIBER=whisper`` loads
faster-whisper lazily on CPU, and ``TRANSCRIBER=groq`` sends the recording to
Groq's hosted Whisper. The default is no transcriber, so tests and demos never
download a model or call a service. Transcript text is content and must never
be logged.
"""

from __future__ import annotations

import importlib
import json
import os
import secrets
import urllib.error
import urllib.request
from collections.abc import Callable
from typing import Any, Protocol, cast


class Transcriber(Protocol):
    def transcribe(self, media: bytes, mime_type: str) -> str | None:
        """Return transcript text, or None when no speech is found."""
        ...


class WhisperTranscriber:
    def __init__(
        self, model: str = "small", device: str = "cpu", compute_type: str = "int8"
    ) -> None:
        self._model_name = model
        self._device = device
        self._compute_type = compute_type
        self._model: Any | None = None

    def _load(self) -> Any:
        if self._model is None:
            faster_whisper: Any = importlib.import_module("faster_whisper")
            self._model = faster_whisper.WhisperModel(
                self._model_name,
                device=self._device,
                compute_type=self._compute_type,
            )
        return self._model

    def transcribe(self, media: bytes, mime_type: str) -> str | None:
        del mime_type  # faster-whisper sniffs the container itself.
        import io

        model = self._load()
        segments, _info = model.transcribe(io.BytesIO(media), language="en", vad_filter=True)
        text = " ".join(
            str(getattr(segment, "text", "")).strip()
            for segment in segments
            if str(getattr(segment, "text", "")).strip()
        ).strip()
        return text or None


Transport = Callable[[str, dict[str, str], bytes], bytes]


class TranscriberError(RuntimeError):
    """A hosted transcription request failed. The message never carries content."""


def _urllib_post(url: str, headers: dict[str, str], body: bytes) -> bytes:
    request = urllib.request.Request(url, data=body, headers=headers, method="POST")  # noqa: S310
    try:
        with urllib.request.urlopen(request, timeout=120) as response:  # noqa: S310
            return cast("bytes", response.read())
    except urllib.error.HTTPError as err:
        raise TranscriberError(f"transcription failed with HTTP {err.code}") from None
    except urllib.error.URLError:
        raise TranscriberError("transcription service could not be reached") from None


GROQ_WHISPER_MODEL = "whisper-large-v3-turbo"
_EXTENSIONS = {"video/webm": "webm", "audio/webm": "webm", "video/mp4": "mp4", "audio/mp4": "m4a"}


class GroqTranscriber:
    """Groq's hosted Whisper. The language is detected, so Pidgin, Hausa and Yoruba get a try."""

    def __init__(
        self,
        api_key: str,
        model: str = GROQ_WHISPER_MODEL,
        transport: Transport | None = None,
    ) -> None:
        if not api_key:
            raise RuntimeError("GROQ_API_KEY is required when TRANSCRIBER=groq")
        self._api_key = api_key
        self._model = model or GROQ_WHISPER_MODEL
        self._post = transport or _urllib_post

    def transcribe(self, media: bytes, mime_type: str) -> str | None:
        base = mime_type.split(";", 1)[0].strip().lower()
        extension = _EXTENSIONS.get(base)
        if extension is None:
            return None  # A photo, or a format Whisper won't take.
        boundary = "meridian" + secrets.token_hex(12)
        parts: list[bytes] = []
        for name, value in (("model", self._model), ("response_format", "json")):
            parts.append(
                f'--{boundary}\r\nContent-Disposition: form-data; name="{name}"\r\n\r\n'
                f"{value}\r\n".encode()
            )
        parts.append(
            f'--{boundary}\r\nContent-Disposition: form-data; name="file"; '
            f'filename="report.{extension}"\r\nContent-Type: {base}\r\n\r\n'.encode()
        )
        body = b"".join(parts) + media + f"\r\n--{boundary}--\r\n".encode()
        raw = self._post(
            "https://api.groq.com/openai/v1/audio/transcriptions",
            {
                "authorization": f"Bearer {self._api_key}",
                "content-type": f"multipart/form-data; boundary={boundary}",
                "user-agent": "meridian-worker",
            },
            body,
        )
        try:
            decoded: Any = json.loads(raw)
            text = decoded["text"]
        except (ValueError, KeyError, TypeError) as err:
            raise TranscriberError("transcription returned an unexpected response") from err
        if not isinstance(text, str):
            raise TranscriberError("transcription returned no text")
        return text.strip() or None


def from_env() -> Transcriber | None:
    choice = os.environ.get("TRANSCRIBER", "none").strip().lower()
    if choice in ("", "none", "off"):
        return None
    if choice == "whisper":
        return WhisperTranscriber(
            model=os.environ.get("WHISPER_MODEL", "small"),
            device=os.environ.get("WHISPER_DEVICE", "cpu"),
            compute_type=os.environ.get("WHISPER_COMPUTE_TYPE", "int8"),
        )
    if choice == "groq":
        return GroqTranscriber(
            os.environ.get("GROQ_API_KEY", "").strip(),
            os.environ.get("TRANSCRIBER_MODEL", "").strip() or GROQ_WHISPER_MODEL,
        )
    raise RuntimeError(f"unknown TRANSCRIBER: {choice}")
