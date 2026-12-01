import hashlib
from collections.abc import Callable, Iterator
from typing import Any

import pytest

from meridian_worker import handlers
from meridian_worker.blob import BlobNotFound
from meridian_worker.handlers.verify_media import (
    InvalidPayload,
    parse_payload,
    verify_media,
)

MEDIA = b"0123456789abcdef"
SENSOR = b"sensor!"


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


class FakeReader:
    """In-memory BlobReader. ``piece_size`` exercises chunk boundaries."""

    def __init__(self, blobs: dict[str, bytes], piece_size: int | None = None) -> None:
        self._blobs = blobs
        self._piece_size = piece_size

    def iter_blob(self, blob_key: str) -> Iterator[bytes]:
        if blob_key not in self._blobs:
            raise BlobNotFound("blob not found")
        data = self._blobs[blob_key]
        size = self._piece_size or max(len(data), 1)
        for offset in range(0, len(data), size):
            yield data[offset : offset + size]


def build_payload(
    *, media: bytes = MEDIA, sensor: bytes | None = SENSOR, chunk_size: int = 5
) -> tuple[dict[str, Any], FakeReader]:
    lengths = [min(chunk_size, len(media) - offset) for offset in range(0, len(media), chunk_size)]
    chunks: list[dict[str, Any]] = []
    start = 0
    for index, length in enumerate(lengths):
        chunks.append(
            {
                "index": index,
                "byteLength": length,
                "mediaSha256": sha256(media[start : start + length]),
            }
        )
        start += length

    payload: dict[str, Any] = {
        "media": {"blobKey": "media-key", "sha256": sha256(media), "byteLength": len(media)},
        "chunks": chunks,
    }
    blobs = {"media-key": media}
    if sensor is not None:
        payload.update(
            {
                "sensorLogBlobKey": "sensor-key",
                "sensorLogSha256": sha256(sensor),
                "sensorLogByteLength": len(sensor),
            }
        )
        blobs["sensor-key"] = sensor
    return payload, FakeReader(blobs)


def test_verifies_media_and_sensor_log() -> None:
    payload, reader = build_payload()
    result = verify_media(payload, reader)
    assert result["ok"] is True
    assert result["reason"] is None
    assert result["media"] == {"sha256": sha256(MEDIA), "byteLength": len(MEDIA)}
    assert result["sensorLog"] == {"sha256": sha256(SENSOR), "byteLength": len(SENSOR)}
    assert result["chunksVerified"] == 4


def test_piece_boundaries_do_not_change_the_result() -> None:
    payload, _ = build_payload()
    one_byte_at_a_time = FakeReader({"media-key": MEDIA, "sensor-key": SENSOR}, piece_size=1)
    assert verify_media(payload, one_byte_at_a_time)["ok"] is True


def test_sensor_log_is_optional() -> None:
    payload, reader = build_payload(sensor=None)
    result = verify_media(payload, reader)
    assert result["ok"] is True
    assert result["sensorLog"] is None


def test_whole_file_hash_mismatch_is_permanent() -> None:
    payload, reader = build_payload()
    payload["media"]["sha256"] = "0" * 64
    result = verify_media(payload, reader)
    assert result["ok"] is False
    assert result["reason"].startswith("media sha256 mismatch")
    assert result["media"]["sha256"] == sha256(MEDIA)


def test_whole_file_size_mismatch_is_permanent() -> None:
    payload, reader = build_payload()
    reader = FakeReader({"media-key": MEDIA + b"x", "sensor-key": SENSOR})
    result = verify_media(payload, reader)
    assert result["ok"] is False
    assert result["reason"].startswith("media byteLength mismatch")
    assert result["media"]["byteLength"] == len(MEDIA) + 1


def test_chunk_hash_mismatch_names_the_chunk() -> None:
    payload, reader = build_payload()
    payload["chunks"][1]["mediaSha256"] = "0" * 64
    result = verify_media(payload, reader)
    assert result["ok"] is False
    assert result["reason"].startswith("chunk 1 sha256 mismatch")
    assert result["chunksVerified"] == 1


def test_sensor_log_mismatch_is_permanent() -> None:
    payload, reader = build_payload()
    payload["sensorLogSha256"] = "0" * 64
    result = verify_media(payload, reader)
    assert result["ok"] is False
    assert result["reason"].startswith("sensor log sha256 mismatch")
    assert result["media"] is not None
    assert result["sensorLog"]["sha256"] == sha256(SENSOR)


def test_missing_media_is_permanent() -> None:
    payload, _ = build_payload()
    result = verify_media(payload, FakeReader({}))
    assert result["ok"] is False
    assert result["reason"] == "media blob not found"


def test_missing_sensor_log_is_permanent() -> None:
    payload, _ = build_payload()
    result = verify_media(payload, FakeReader({"media-key": MEDIA}))
    assert result["ok"] is False
    assert result["reason"] == "sensor log blob not found"
    assert result["chunksVerified"] == 4


def test_chunk_lengths_must_add_up_to_the_media_size() -> None:
    payload, reader = build_payload()
    payload["media"]["byteLength"] = len(MEDIA) + 1
    result = verify_media(payload, reader)
    assert result["ok"] is False
    assert result["reason"].startswith("chunk byteLengths add up")


def test_registered_for_the_queue() -> None:
    assert handlers.HANDLERS["verify_media"] is verify_media


def _drop_media(p: dict[str, Any]) -> None:
    p.pop("media")


def _drop_blob_key(p: dict[str, Any]) -> None:
    p["media"].pop("blobKey")


def _uppercase_sha(p: dict[str, Any]) -> None:
    p["media"]["sha256"] = "A" * 64


def _zero_length(p: dict[str, Any]) -> None:
    p["media"]["byteLength"] = 0


def _bool_length(p: dict[str, Any]) -> None:
    p["media"]["byteLength"] = True


def _empty_chunks(p: dict[str, Any]) -> None:
    p["chunks"] = []


def _out_of_order_chunks(p: dict[str, Any]) -> None:
    p["chunks"][0]["index"] = 1


def _partial_sensor_log(p: dict[str, Any]) -> None:
    p.pop("sensorLogBlobKey")


MUTATIONS: list[Callable[[dict[str, Any]], None]] = [
    _drop_media,
    _drop_blob_key,
    _uppercase_sha,
    _zero_length,
    _bool_length,
    _empty_chunks,
    _out_of_order_chunks,
    _partial_sensor_log,
]


@pytest.mark.parametrize("mutate", MUTATIONS)
def test_invalid_payloads_raise(mutate: Callable[[dict[str, Any]], None]) -> None:
    payload, _ = build_payload()
    mutate(payload)
    with pytest.raises(InvalidPayload):
        parse_payload(payload)
    with pytest.raises(InvalidPayload):
        verify_media(payload, FakeReader({}))
