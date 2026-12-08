import { createHash } from "node:crypto";
import { unzipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { getBlobStore } from "../storage/blob";
import { writeZip, type ZipFileRecord } from "./zip";

async function readAll(key: string): Promise<Buffer> {
  const parts: Uint8Array[] = [];
  for await (const part of (await getBlobStore().read(key))!) parts.push(part);
  return Buffer.concat(parts);
}

const sha = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

describe("writeZip", () => {
  it("streams files into storage and reports every hash", async () => {
    const key = `test/${crypto.randomUUID()}.zip`;
    const video = new Uint8Array(3 * 1024 * 1024).map((_, i) => (i * 7) % 256);
    let seenBeforeList: readonly ZipFileRecord[] = [];

    const result = await writeZip(getBlobStore(), key, async function* (written) {
      yield {
        path: "reports/a/media.webm",
        body: (async function* () {
          yield video.subarray(0, 1000);
          yield video.subarray(1000);
        })(),
      };
      seenBeforeList = [...written];
      yield { path: "pack.json", body: new TextEncoder().encode(JSON.stringify(written)) };
    });

    const zipBytes = await readAll(key);
    expect(result.sha256).toBe(sha(zipBytes));
    expect(result.byteLength).toBe(zipBytes.length);
    expect(seenBeforeList).toEqual([
      { path: "reports/a/media.webm", sha256: sha(video), byteLength: video.length },
    ]);

    const unzipped = unzipSync(zipBytes);
    expect(Buffer.compare(Buffer.from(unzipped["reports/a/media.webm"]!), Buffer.from(video))).toBe(
      0,
    );
    expect(result.files.map((f) => f.path)).toEqual(["reports/a/media.webm", "pack.json"]);
    expect(result.files[1]!.sha256).toBe(sha(unzipped["pack.json"]!));
    await getBlobStore().delete(key);
  });

  it("passes a failure through and does not report success", async () => {
    const key = `test/${crypto.randomUUID()}.zip`;
    await expect(
      writeZip(getBlobStore(), key, async function* () {
        yield { path: "a.txt", body: new Uint8Array([1]) };
        throw new Error("source vanished");
      }),
    ).rejects.toThrow("source vanished");
  });
});
