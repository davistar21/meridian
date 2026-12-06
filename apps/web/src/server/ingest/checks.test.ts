import { b64urlDecode, b64urlEncode, signManifest } from "@meridian/core";
import { describe, expect, it } from "vitest";
import { signedCapture } from "../../../test/capture";
import { checkManifest, clockJumpMs } from "./checks";
import { electionWindow } from "./window";

const window = electionWindow("2027-01-16", {
  opens: "06:00",
  closes: "23:59",
  closesDaysAfter: 1,
  lateSubmissionDays: 7,
});
const placeId = "00000000-0000-4000-8000-0000000000b1";
const noon = "2027-01-16T11:00:00.000Z";

describe("checkManifest", () => {
  it("passes a genuine capture filmed inside the window", async () => {
    const { signed } = await signedCapture({ placeId, startedAt: noon });
    expect(await checkManifest(signed, window)).toEqual({ ok: true });
  });

  it("rejects a flipped signature byte or an edited detail", async () => {
    const { signed } = await signedCapture({ placeId, startedAt: noon });
    const sig = b64urlDecode(signed.signature);
    sig[3] = (sig[3] ?? 0) ^ 1;
    expect(await checkManifest({ ...signed, signature: b64urlEncode(sig) }, window)).toMatchObject({
      reason: "invalid_device_signature",
    });
    const edited = { ...signed, manifest: { ...signed.manifest, placeId: crypto.randomUUID() } };
    expect(await checkManifest(edited, window)).toMatchObject({
      reason: "invalid_device_signature",
    });
  });

  it("names the broken video piece even when the phone signed the broken chain", async () => {
    const { signed, keys } = await signedCapture({ placeId, startedAt: noon });
    const chunks = signed.manifest.chunks.map((c) =>
      c.index === 1 ? { ...c, mediaSha256: "0".repeat(64) } : c,
    );
    const resigned = await signManifest(keys.privateKey, { ...signed.manifest, chunks });
    expect(await checkManifest(resigned, window)).toEqual({
      ok: false,
      reason: "chain_broken",
      detail: "chunk 1",
    });
  });

  it("rejects footage filmed outside the window or ending before it starts", async () => {
    const before = await signedCapture({ placeId, startedAt: "2027-01-16T04:59:00.000Z" });
    expect(await checkManifest(before.signed, window)).toMatchObject({
      reason: "captured_outside_window",
    });
    const after = await signedCapture({ placeId, startedAt: "2027-01-17T22:59:58.000Z" });
    expect(await checkManifest(after.signed, window)).toMatchObject({
      reason: "captured_outside_window",
    });
    const backwards = await signedCapture({
      placeId,
      startedAt: noon,
      endedAt: "2027-01-16T10:59:00.000Z",
    });
    expect(await checkManifest(backwards.signed, window)).toMatchObject({
      reason: "bad_timestamps",
    });
  });

  it("measures how far the wall clock and the phone's stopwatch disagree", async () => {
    const { signed } = await signedCapture({ placeId, startedAt: noon });
    expect(clockJumpMs(signed)).toBe(0);
    const jumped = { ...signed, manifest: { ...signed.manifest, monotonicDurationMs: 1_000 } };
    expect(clockJumpMs(jumped)).toBe(5_000);
  });
});
