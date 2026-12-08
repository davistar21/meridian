import "server-only";
import { Readable } from "node:stream";
import { BlobSASPermissions, BlobServiceClient, type ContainerClient } from "@azure/storage-blob";
import { env } from "../env";

export interface UploadTarget {
  url: string;
  expiresAt: Date;
  /** Headers the client must send with its PUT. */
  headers: Record<string, string>;
}

/**
 * Evidence storage. Media goes straight from the phone to storage via a
 * short-lived upload URL, never through Next.js. Swap the implementation
 * (e.g. for S3-compatible storage) without touching callers.
 */
export interface BlobStore {
  createUploadUrl(
    key: string,
    opts: { contentType: string; ttlSeconds?: number },
  ): Promise<UploadTarget>;
  createDownloadUrl(key: string, opts?: { ttlSeconds?: number }): Promise<string>;
  head(key: string): Promise<{ byteLength: number; contentType: string | undefined } | null>;
  delete(key: string): Promise<void>;
  ping(): Promise<boolean>;
  /** Stream a stored file piece by piece (server-side only, e.g. evidence packs). Null if missing. */
  read(key: string): Promise<AsyncIterable<Uint8Array> | null>;
  /** Store a file from a stream of pieces, so large files never sit in memory whole. */
  write(key: string, body: AsyncIterable<Uint8Array>, opts: { contentType: string }): Promise<void>;
}

export class AzureBlobStore implements BlobStore {
  private readonly container: ContainerClient;
  private ensured: Promise<unknown> | undefined;

  constructor(connectionString: string, containerName: string) {
    this.container =
      BlobServiceClient.fromConnectionString(connectionString).getContainerClient(containerName);
  }

  /** Creates the private container on first use (dev convenience; idempotent in prod). */
  private ensure() {
    // Don't cache a failure: if storage was down, try again on the next call.
    this.ensured ??= this.container.createIfNotExists().catch((err: unknown) => {
      this.ensured = undefined;
      throw err;
    });
    return this.ensured;
  }

  async createUploadUrl(key: string, opts: { contentType: string; ttlSeconds?: number }) {
    await this.ensure();
    const expiresAt = new Date(Date.now() + (opts.ttlSeconds ?? 600) * 1000);
    const url = await this.container.getBlockBlobClient(key).generateSasUrl({
      permissions: BlobSASPermissions.parse("cw"), // create + write only, no read
      expiresOn: expiresAt,
      contentType: opts.contentType,
    });
    return {
      url,
      expiresAt,
      headers: { "x-ms-blob-type": "BlockBlob", "content-type": opts.contentType },
    };
  }

  async createDownloadUrl(key: string, opts: { ttlSeconds?: number } = {}) {
    await this.ensure();
    return this.container.getBlockBlobClient(key).generateSasUrl({
      permissions: BlobSASPermissions.parse("r"),
      expiresOn: new Date(Date.now() + (opts.ttlSeconds ?? 300) * 1000),
    });
  }

  async head(key: string) {
    await this.ensure();
    const blob = this.container.getBlockBlobClient(key);
    if (!(await blob.exists())) return null;
    const props = await blob.getProperties();
    return { byteLength: props.contentLength ?? 0, contentType: props.contentType };
  }

  async delete(key: string) {
    await this.ensure();
    await this.container.getBlockBlobClient(key).deleteIfExists();
  }

  async read(key: string): Promise<AsyncIterable<Uint8Array> | null> {
    await this.ensure();
    const blob = this.container.getBlockBlobClient(key);
    if (!(await blob.exists())) return null;
    const res = await blob.download();
    if (!res.readableStreamBody) throw new Error("blob download returned no body");
    return res.readableStreamBody as AsyncIterable<Uint8Array>;
  }

  async write(key: string, body: AsyncIterable<Uint8Array>, opts: { contentType: string }) {
    await this.ensure();
    await this.container
      .getBlockBlobClient(key)
      .uploadStream(Readable.from(asBuffers(body)), 4 * 1024 * 1024, 4, {
        blobHTTPHeaders: { blobContentType: opts.contentType },
      });
  }

  async ping() {
    try {
      await this.ensure();
      await this.container.getProperties();
      return true;
    } catch {
      return false;
    }
  }
}

/** Azure's uploader copies pieces with Buffer methods, so plain byte arrays are wrapped (no copy). */
async function* asBuffers(body: AsyncIterable<Uint8Array>) {
  for await (const piece of body) {
    yield Buffer.isBuffer(piece)
      ? piece
      : Buffer.from(piece.buffer, piece.byteOffset, piece.byteLength);
  }
}

let store: BlobStore | undefined;

export function getBlobStore(): BlobStore {
  store ??= new AzureBlobStore(env().BLOB_CONNECTION_STRING, env().BLOB_CONTAINER);
  return store;
}
