from collections.abc import Callable, Iterator

import pytest
from azure.core.exceptions import ResourceNotFoundError

from meridian_worker.blob import AzureBlobReader, BlobNotFound


class _Downloader:
    def chunks(self) -> Iterator[bytes]:
        yield b"ab"
        yield b"cd"


class _Blob:
    def download_blob(self, max_concurrency: int) -> _Downloader:
        assert max_concurrency == 1
        return _Downloader()


class _MissingBlob:
    def download_blob(self, max_concurrency: int) -> _Downloader:
        raise ResourceNotFoundError("missing")


class _Container:
    def __init__(self, blob: _Blob | _MissingBlob) -> None:
        self._blob = blob

    def get_blob_client(self, blob_key: str) -> _Blob | _MissingBlob:
        assert blob_key
        return self._blob


class _Service:
    def __init__(self, blob: _Blob | _MissingBlob) -> None:
        self._blob = blob

    def get_container_client(self, container_name: str) -> _Container:
        assert container_name
        return _Container(self._blob)


def _fake_service(blob: _Blob | _MissingBlob) -> Callable[[str], _Service]:
    return lambda connection_string: _Service(blob)


def test_iter_blob_yields_sdk_chunks(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(
        "meridian_worker.blob.BlobServiceClient.from_connection_string",
        _fake_service(_Blob()),
    )
    reader = AzureBlobReader("UseDevelopmentStorage=true")
    assert b"".join(reader.iter_blob("media-key")) == b"abcd"


def test_missing_blob_maps_to_blob_not_found(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(
        "meridian_worker.blob.BlobServiceClient.from_connection_string",
        _fake_service(_MissingBlob()),
    )
    reader = AzureBlobReader("UseDevelopmentStorage=true")
    with pytest.raises(BlobNotFound):
        list(reader.iter_blob("missing-key"))
