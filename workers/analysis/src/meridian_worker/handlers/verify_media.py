"""verify_media: check a captured blob against the signed manifest.

The payload is deliberately minimal and PII-free: blob keys, SHA-256 hashes,
byte lengths and chunk boundaries. It never contains location, pseudonym or
note text.

Permanent mismatches return ``{"ok": False, "reason": ...}`` so the queue marks
the job done and Noah's ingest can reject the report. Transient storage errors
raise and the queue retries with backoff.
"""

import hashlib
import re
from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from typing import Any, cast

from ..blob import BlobNotFound, BlobReader, from_env

_SHA256 = re.compile(r"^[0-9a-f]{64}$")


class InvalidPayload(ValueError):
    """The queued payload does not match the verify_media contract."""


@dataclass(frozen=True, slots=True)
class BlobSpec:
    blob_key: str
    sha256: str
    byte_length: int


@dataclass(frozen=True, slots=True)
class ChunkSpec:
    index: int
    byte_length: int
    media_sha256: str


@dataclass(frozen=True, slots=True)
class VerifyMediaSpec:
    media: BlobSpec
    chunks: tuple[ChunkSpec, ...]
    sensor_log: BlobSpec | None


@dataclass(frozen=True, slots=True)
class BlobDigest:
    sha256: str
    byte_length: int


def _object(value: object, label: str) -> dict[str, Any]:
    if not isinstance(value, dict):
        raise InvalidPayload(f"{label} must be an object")
    return cast("dict[str, Any]", value)


def _string(obj: dict[str, Any], key: str, label: str) -> str:
    value = obj.get(key)
    if not isinstance(value, str) or value == "":
        raise InvalidPayload(f"{label}.{key} must be a non-empty string")
    if len(value) > 1024:
        raise InvalidPayload(f"{label}.{key} is too long")
    return value


def _sha256(obj: dict[str, Any], key: str, label: str) -> str:
    value = _string(obj, key, label)
    if not _SHA256.fullmatch(value):
        raise InvalidPayload(f"{label}.{key} must be a lowercase hex SHA-256")
    return value


def _positive_int(obj: dict[str, Any], key: str, label: str) -> int:
    value = obj.get(key)
    if isinstance(value, bool) or not isinstance(value, int) or value <= 0:
        raise InvalidPayload(f"{label}.{key} must be a positive integer")
    return value


def _nonnegative_int(obj: dict[str, Any], key: str, label: str) -> int:
    value = obj.get(key)
    if isinstance(value, bool) or not isinstance(value, int) or value < 0:
        raise InvalidPayload(f"{label}.{key} must be a non-negative integer")
    return value


def parse_payload(payload: dict[str, Any]) -> VerifyMediaSpec:
    media = _object(payload.get("media"), "media")
    media_spec = BlobSpec(
        blob_key=_string(media, "blobKey", "media"),
        sha256=_sha256(media, "sha256", "media"),
        byte_length=_positive_int(media, "byteLength", "media"),
    )

    raw_chunks = payload.get("chunks")
    if not isinstance(raw_chunks, list) or not raw_chunks:
        raise InvalidPayload("chunks must be a non-empty array")
    chunks: list[ChunkSpec] = []
    for position, raw in enumerate(cast("list[object]", raw_chunks)):
        label = f"chunks[{position}]"
        chunk = _object(raw, label)
        index = _nonnegative_int(chunk, "index", label)
        if index != position:
            raise InvalidPayload("chunks must be ordered by index starting at 0")
        chunks.append(
            ChunkSpec(
                index=index,
                byte_length=_positive_int(chunk, "byteLength", label),
                media_sha256=_sha256(chunk, "mediaSha256", label),
            )
        )

    sensor_keys = ("sensorLogBlobKey", "sensorLogSha256", "sensorLogByteLength")
    present = [payload.get(key) is not None for key in sensor_keys]
    if any(present) and not all(present):
        raise InvalidPayload("sensor log fields must be provided together")
    sensor_log = None
    if all(present):
        sensor_log = BlobSpec(
            blob_key=_string(payload, "sensorLogBlobKey", "payload"),
            sha256=_sha256(payload, "sensorLogSha256", "payload"),
            byte_length=_positive_int(payload, "sensorLogByteLength", "payload"),
        )

    return VerifyMediaSpec(media=media_spec, chunks=tuple(chunks), sensor_log=sensor_log)


def _consume(stream: Iterable[bytes], chunk_lengths: Sequence[int]) -> tuple[BlobDigest, list[str]]:
    """Hash a stream once, also hashing each declared chunk boundary."""
    whole = hashlib.sha256()
    total = 0
    chunk_hashes: list[str] = []
    chunk_index = 0
    remaining = chunk_lengths[0] if chunk_lengths else 0
    current = hashlib.sha256()

    for piece in stream:
        if not piece:
            continue
        whole.update(piece)
        total += len(piece)
        offset = 0
        while offset < len(piece) and chunk_index < len(chunk_lengths):
            take = min(remaining, len(piece) - offset)
            current.update(piece[offset : offset + take])
            offset += take
            remaining -= take
            if remaining == 0:
                chunk_hashes.append(current.hexdigest())
                chunk_index += 1
                current = hashlib.sha256()
                if chunk_index < len(chunk_lengths):
                    remaining = chunk_lengths[chunk_index]

    return BlobDigest(sha256=whole.hexdigest(), byte_length=total), chunk_hashes


def _digest_dict(digest: BlobDigest | None) -> dict[str, Any] | None:
    if digest is None:
        return None
    return {"sha256": digest.sha256, "byteLength": digest.byte_length}


def _failure(
    reason: str,
    *,
    media: BlobDigest | None = None,
    sensor_log: BlobDigest | None = None,
    chunks_verified: int = 0,
) -> dict[str, Any]:
    return {
        "ok": False,
        "reason": reason,
        "media": _digest_dict(media),
        "sensorLog": _digest_dict(sensor_log),
        "chunksVerified": chunks_verified,
    }


def verify(spec: VerifyMediaSpec, reader: BlobReader) -> dict[str, Any]:
    chunk_lengths = [chunk.byte_length for chunk in spec.chunks]
    expected_total = sum(chunk_lengths)
    if expected_total != spec.media.byte_length:
        return _failure(
            f"chunk byteLengths add up to {expected_total}, "
            f"expected media byteLength {spec.media.byte_length}"
        )

    try:
        media_digest, chunk_hashes = _consume(reader.iter_blob(spec.media.blob_key), chunk_lengths)
    except BlobNotFound:
        return _failure("media blob not found")

    if media_digest.byte_length != spec.media.byte_length:
        return _failure(
            f"media byteLength mismatch: expected {spec.media.byte_length}, "
            f"got {media_digest.byte_length}",
            media=media_digest,
        )
    if media_digest.sha256 != spec.media.sha256:
        return _failure(
            f"media sha256 mismatch: expected {spec.media.sha256}, got {media_digest.sha256}",
            media=media_digest,
        )
    for expected, actual in zip(spec.chunks, chunk_hashes, strict=True):
        if actual != expected.media_sha256:
            return _failure(
                f"chunk {expected.index} sha256 mismatch: expected "
                f"{expected.media_sha256}, got {actual}",
                media=media_digest,
                chunks_verified=expected.index,
            )

    sensor_digest: BlobDigest | None = None
    if spec.sensor_log is not None:
        try:
            sensor_digest, _ = _consume(reader.iter_blob(spec.sensor_log.blob_key), [])
        except BlobNotFound:
            return _failure(
                "sensor log blob not found",
                media=media_digest,
                chunks_verified=len(spec.chunks),
            )
        if sensor_digest.byte_length != spec.sensor_log.byte_length:
            return _failure(
                f"sensor log byteLength mismatch: expected "
                f"{spec.sensor_log.byte_length}, got {sensor_digest.byte_length}",
                media=media_digest,
                sensor_log=sensor_digest,
                chunks_verified=len(spec.chunks),
            )
        if sensor_digest.sha256 != spec.sensor_log.sha256:
            return _failure(
                f"sensor log sha256 mismatch: expected {spec.sensor_log.sha256}, "
                f"got {sensor_digest.sha256}",
                media=media_digest,
                sensor_log=sensor_digest,
                chunks_verified=len(spec.chunks),
            )

    return {
        "ok": True,
        "reason": None,
        "media": _digest_dict(media_digest),
        "sensorLog": _digest_dict(sensor_digest),
        "chunksVerified": len(spec.chunks),
    }


def verify_media(payload: dict[str, Any], reader: BlobReader | None = None) -> dict[str, Any]:
    """Handler entry point. ``reader`` is injectable for tests."""
    spec = parse_payload(payload)
    return verify(spec, reader if reader is not None else from_env())
