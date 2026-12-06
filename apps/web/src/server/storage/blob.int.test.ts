import { describe, expect, it } from "vitest";
import { getBlobStore } from "./blob";

async function collect(body: AsyncIterable<Uint8Array>): Promise<Uint8Array> {
  const parts: Uint8Array[] = [];
  for await (const part of body) parts.push(part);
  return Buffer.concat(parts);
}

async function* pieces(...chunks: Uint8Array[]) {
  for (const chunk of chunks) yield chunk;
}

describe("BlobStore read/write", () => {
  it("stores a file sent in pieces and reads back the same bytes", async () => {
    const store = getBlobStore();
    const key = `test/${crypto.randomUUID()}`;
    const big = new Uint8Array(5 * 1024 * 1024).map((_, i) => i % 251);
    await store.write(key, pieces(new Uint8Array([1, 2, 3]), big), {
      contentType: "application/zip",
    });

    const head = await store.head(key);
    expect(head).toEqual({ byteLength: big.length + 3, contentType: "application/zip" });
    const body = await store.read(key);
    const bytes = await collect(body!);
    expect(bytes.subarray(0, 3)).toEqual(Buffer.from([1, 2, 3]));
    expect(Buffer.compare(bytes.subarray(3), Buffer.from(big))).toBe(0);
    await store.delete(key);
  });

  it("returns null for a missing file", async () => {
    expect(await getBlobStore().read(`test/${crypto.randomUUID()}`)).toBeNull();
  });
});
