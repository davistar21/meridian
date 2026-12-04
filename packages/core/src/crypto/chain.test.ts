import { describe, expect, it } from "vitest";
import { concatBytes, hexEncode, utf8 } from "./encoding";
import { type ChainLink, ZERO_HASH, chainStep, verifyChain } from "./chain";
import { sha256, sha256Hex } from "./hash";

async function buildChain(pieces: string[]): Promise<ChainLink[]> {
  const links: ChainLink[] = [];
  let prev = ZERO_HASH;
  for (const [index, piece] of pieces.entries()) {
    const mediaSha256 = await sha256Hex(utf8(`media:${piece}`));
    const sensorDigest = await sha256Hex(utf8(`sensor:${piece}`));
    prev = await chainStep(prev, mediaSha256, sensorDigest);
    links.push({ index, mediaSha256, sensorDigest, chainHash: hexEncode(prev) });
  }
  return links;
}

describe("capture chain", () => {
  it("is SHA256(prev || media || sensor) over raw bytes, starting from zeros", async () => {
    const media = await sha256(utf8("a"));
    const sensor = await sha256(utf8("b"));
    const expected = await sha256(concatBytes(ZERO_HASH, media, sensor));
    expect(await chainStep(ZERO_HASH, hexEncode(media), hexEncode(sensor))).toEqual(expected);
  });

  it("verifies an untouched chain and returns its head", async () => {
    const chain = await buildChain(["0", "1", "2", "3"]);
    expect(await verifyChain(chain)).toEqual({ ok: true, head: chain[3]?.chainHash });
  });

  it("names the exact chunk whose media was changed", async () => {
    const chain = await buildChain(["0", "1", "2", "3"]);
    const forged = chain.map((c) =>
      c.index === 2
        ? { ...c, mediaSha256: c.mediaSha256.replace(/^./, (d) => (d === "0" ? "1" : "0")) }
        : c,
    );
    expect(await verifyChain(forged)).toEqual({
      ok: false,
      failedIndex: 2,
      reason: "hash_mismatch",
    });
  });

  it("detects a changed sensor digest, a dropped chunk and reordering", async () => {
    const chain = await buildChain(["0", "1", "2"]);
    const sensorForged = chain.map((c, i) =>
      i === 0 ? { ...c, sensorDigest: "f".repeat(64) } : c,
    );
    expect(await verifyChain(sensorForged)).toMatchObject({ ok: false, failedIndex: 0 });

    const dropped = [chain[0], chain[2]].map((c, i) => ({ ...(c as ChainLink), index: i }));
    expect(await verifyChain(dropped)).toMatchObject({ ok: false, failedIndex: 1 });

    const swapped = [chain[1], chain[0], chain[2]] as ChainLink[];
    expect(await verifyChain(swapped)).toMatchObject({
      ok: false,
      failedIndex: 0,
      reason: "out_of_order",
    });
  });

  it("rejects an empty chain and malformed digests", async () => {
    expect(await verifyChain([])).toMatchObject({ ok: false, reason: "empty" });
    await expect(chainStep(ZERO_HASH, "XYZ", "0".repeat(64))).rejects.toThrow();
    await expect(chainStep(new Uint8Array(31), "0".repeat(64), "0".repeat(64))).rejects.toThrow();
  });
});
