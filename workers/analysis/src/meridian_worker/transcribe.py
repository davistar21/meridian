"""Speech-to-text behind a seam.

Payload transcripts are used as-is. Otherwise ``TRANSCRIBER=whisper`` loads
faster-whisper lazily on CPU; the default is no transcriber so tests and demos
never download a model. Transcript text is content and must never be logged.
"""

from __future__ import annotations

import importlib
import os
from typing import Any, Protocol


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
    raise RuntimeError(f"unknown TRANSCRIBER: {choice}")
