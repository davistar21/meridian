import { SignedManifest, generateDeviceKey, verifyChain, verifyManifest } from "@meridian/core";
import { describe, expect, it } from "vitest";
import { EvidenceBuilder, signCapture } from "./evidence";

const bytes = (...n: number[]) => new Uint8Array(n);
const motion = (t: number) => [{ t, a: [0, 9.8, 0] as [number, number, number], r: null }];

async function capture() {
  const b = new EvidenceBuilder();
  // Fire without awaiting: order must still be kept.
  void b.addChunk(bytes(1, 2, 3), motion(0));
  void b.addChunk(bytes(4, 5), motion(2000));
  await b.addChunk(bytes(6), motion(4000));
  return b;
}

describe("evidence chain", () => {
  it("links chunks in order and joins the media", async () => {
    const evidence = await (await capture()).finish(null);
    expect(evidence.chunks.map((c) => c.index)).toEqual([0, 1, 2]);
    expect(Array.from(evidence.media)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(await verifyChain(evidence.chunks)).toEqual({ ok: true, head: evidence.chainHead });
  });

  it("signs a v2 manifest with place and type inside", async () => {
    const evidence = await (
      await capture()
    ).finish({
      lat: 6.5,
      lng: 3.35,
      accuracyM: 12,
      capturedAt: "2027-01-16T09:00:00.000Z",
    });
    const signed = SignedManifest.parse(
      await signCapture({
        placeId: "00000000-0000-4000-8000-0000000d0002",
        observerType: "vote_buying",
        captureType: "video",
        mimeType: "video/webm",
        startedAt: "2027-01-16T09:00:00.000Z",
        endedAt: "2027-01-16T09:00:06.000Z",
        monotonicDurationMs: 6000.4,
        location: null,
        evidence,
        keyPair: await generateDeviceKey(),
      }),
    );
    expect(signed.manifest.observerType).toBe("vote_buying");
    expect(await verifyManifest(signed)).toBe(true);

    const tampered = {
      ...signed,
      manifest: { ...signed.manifest, observerType: "other" as const },
    };
    expect(await verifyManifest(tampered)).toBe(false);
  });

  it("refuses an empty recording", async () => {
    await expect(new EvidenceBuilder().finish(null)).rejects.toThrow(/Nothing/);
  });
});
