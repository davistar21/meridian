import { describe, expect, it } from "vitest";
import { Sha256Hex } from "../primitives";
import { utf8 } from "./encoding";
import { sha256, sha256Hex } from "./hash";

describe("sha256", () => {
  it("matches the FIPS 180-2 test vectors", async () => {
    expect(await sha256Hex(utf8(""))).toBe(
      "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
    );
    expect(await sha256Hex(utf8("abc"))).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });

  it("returns 32 bytes and a valid Sha256Hex", async () => {
    expect((await sha256(utf8("x"))).length).toBe(32);
    expect(Sha256Hex.safeParse(await sha256Hex(utf8("x"))).success).toBe(true);
  });

  it("hashes only the viewed slice of a larger buffer", async () => {
    const big = utf8("xxabcxx");
    expect(await sha256Hex(big.subarray(2, 5))).toBe(await sha256Hex(utf8("abc")));
  });

  it("hashes only the viewed bytes of a pooled Node Buffer", async () => {
    // Small Buffers share one pool; Buffer#slice is a view, not a copy.
    // core is typed for the browser too, so reach Node's Buffer without its types.
    const { Buffer } = globalThis as unknown as { Buffer: { from(s: string): Uint8Array } };
    const pooled = Buffer.from("abc");
    expect(pooled.buffer.byteLength).toBeGreaterThan(pooled.byteLength);
    expect(await sha256Hex(pooled)).toBe(await sha256Hex(utf8("abc")));
  });

  it("changes completely when one byte changes", async () => {
    const a = utf8("ballot box");
    const b = utf8("ballot boy");
    expect(await sha256Hex(a)).not.toBe(await sha256Hex(b));
  });
});
