import "server-only";
import { createHash } from "node:crypto";
import { Zip, ZipPassThrough } from "fflate";
import type { BlobStore } from "../storage/blob";

export interface ZipEntry {
  path: string;
  body: Uint8Array | AsyncIterable<Uint8Array>;
}

export interface ZipFileRecord {
  path: string;
  sha256: string;
  byteLength: number;
}

export interface ZipResult {
  sha256: string;
  byteLength: number;
  files: ZipFileRecord[];
}

/** Classic zip (no zip64) can't hold more than this; fail clearly instead of writing a broken file. */
export const MAX_ZIP_BYTES = 0xffff_ffff - 64 * 1024 * 1024;

/** Bytes allowed to wait for the uploader before we stop reading more input. */
const BUFFER_LIMIT = 16 * 1024 * 1024;

/** A queue of zip pieces between fflate (producer) and the blob upload (consumer). */
class Pipe implements AsyncIterable<Uint8Array> {
  private queue: Uint8Array[] = [];
  private queued = 0;
  private closed = false;
  private error: unknown;
  private wakeReader: (() => void) | undefined;
  private wakeWriter: (() => void) | undefined;

  push(piece: Uint8Array) {
    this.queue.push(piece);
    this.queued += piece.length;
    this.wakeReader?.();
  }

  close() {
    this.closed = true;
    this.wakeReader?.();
  }

  fail(error: unknown) {
    this.error = error;
    this.close();
  }

  /** Resolves once the uploader has caught up enough to accept more. */
  async room(): Promise<void> {
    while (this.queued > BUFFER_LIMIT && this.error === undefined) {
      await new Promise<void>((resolve) => (this.wakeWriter = resolve));
    }
  }

  async *[Symbol.asyncIterator]() {
    for (;;) {
      const piece = this.queue.shift();
      if (piece) {
        this.queued -= piece.length;
        if (this.queued <= BUFFER_LIMIT) this.wakeWriter?.();
        yield piece;
        continue;
      }
      if (this.error !== undefined) throw this.error;
      if (this.closed) return;
      await new Promise<void>((resolve) => (this.wakeReader = resolve));
    }
  }
}

async function* pieces(body: ZipEntry["body"]): AsyncIterable<Uint8Array> {
  if (body instanceof Uint8Array) yield body;
  else yield* body;
}

/**
 * Stream a zip straight into storage. `produce` is handed the list of files
 * written so far (with their hashes), so later entries such as pack.json and
 * the certificate can list earlier ones. Files are stored, not compressed:
 * video is already compressed and stored entries are simplest to verify.
 */
export async function writeZip(
  store: BlobStore,
  key: string,
  produce: (written: readonly ZipFileRecord[]) => AsyncIterable<ZipEntry>,
): Promise<ZipResult> {
  const pipe = new Pipe();
  const zipHash = createHash("sha256");
  let zipBytes = 0;
  const zip = new Zip((err, piece, final) => {
    if (err) return pipe.fail(err);
    zipHash.update(piece);
    zipBytes += piece.length;
    pipe.push(piece);
    if (final) pipe.close();
  });
  const upload = store.write(key, pipe, { contentType: "application/zip" });
  const files: ZipFileRecord[] = [];

  try {
    for await (const entry of produce(files)) {
      const file = new ZipPassThrough(entry.path);
      zip.add(file);
      const hash = createHash("sha256");
      let byteLength = 0;
      for await (const piece of pieces(entry.body)) {
        hash.update(piece);
        byteLength += piece.length;
        if (zipBytes + byteLength > MAX_ZIP_BYTES) throw new Error("pack too large for a zip file");
        file.push(piece);
        await pipe.room();
      }
      file.push(new Uint8Array(0), true);
      files.push({ path: entry.path, sha256: hash.digest("hex"), byteLength });
    }
    zip.end();
  } catch (err) {
    zip.terminate();
    pipe.fail(err);
    await upload.catch(() => undefined);
    throw err;
  }

  await upload;
  return { sha256: zipHash.digest("hex"), byteLength: zipBytes, files };
}
