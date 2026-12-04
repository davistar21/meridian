import { describe, expect, it } from "vitest";
import { EcP256PublicJwk } from "../primitives";
import { b64urlDecode, b64urlEncode } from "./encoding";
import {
  exportPublicJwk,
  generateDeviceKey,
  jwkThumbprint,
  signManifest,
  verifyManifest,
} from "./device";

async function sampleManifest() {
  const keys = await generateDeviceKey();
  const manifest = {
    version: 1,
    captureType: "video",
    startedAt: "2027-01-16T09:00:00+01:00",
    chunks: [
      { index: 0, chainHash: "a".repeat(64) },
      { index: 1, chainHash: "b".repeat(64) },
    ],
    chainHead: "b".repeat(64),
    location: { lat: 6.5244, lng: 3.3792, accuracyM: 12 },
    devicePublicKey: await exportPublicJwk(keys.publicKey),
  };
  return { keys, manifest };
}

describe("device key", () => {
  it("cannot be exported from the device", async () => {
    const { privateKey, publicKey } = await generateDeviceKey();
    expect(privateKey.extractable).toBe(false);
    await expect(crypto.subtle.exportKey("jwk", privateKey)).rejects.toThrow();
    expect(EcP256PublicJwk.safeParse(await exportPublicJwk(publicKey)).success).toBe(true);
  });

  it("has a stable RFC 7638 thumbprint", async () => {
    // RFC 7638 §3.1 uses RSA; this pins our EC form: SHA-256 of {"crv","kty","x","y"} in order.
    const jwk = { kty: "EC", crv: "P-256", x: "AAAA", y: "BBBB" } as const;
    const a = await jwkThumbprint(jwk);
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(await jwkThumbprint({ ...jwk })).toBe(a);
    expect(await jwkThumbprint({ ...jwk, x: "AAAB" })).not.toBe(a);
  });
});

describe("manifest signatures", () => {
  it("verifies a genuine signature, regardless of key order", async () => {
    const { keys, manifest } = await sampleManifest();
    const signed = await signManifest(keys.privateKey, manifest);
    expect(await verifyManifest(signed)).toBe(true);
    const reordered = Object.fromEntries(Object.entries(manifest).reverse()) as typeof manifest;
    expect(await verifyManifest({ ...signed, manifest: reordered })).toBe(true);
  });

  it("fails when any field is changed", async () => {
    const { keys, manifest } = await sampleManifest();
    const signed = await signManifest(keys.privateKey, manifest);
    const edits = [
      { ...manifest, startedAt: "2027-01-16T09:00:01+01:00" },
      { ...manifest, location: { ...manifest.location, lat: 6.5245 } },
      { ...manifest, captureType: "photo" },
    ];
    for (const edited of edits) {
      expect(await verifyManifest({ ...signed, manifest: edited })).toBe(false);
    }
  });

  it("fails when one byte of the signature is flipped", async () => {
    const { keys, manifest } = await sampleManifest();
    const signed = await signManifest(keys.privateKey, manifest);
    const sig = b64urlDecode(signed.signature);
    sig[10] = (sig[10] ?? 0) ^ 0x01;
    expect(await verifyManifest({ ...signed, signature: b64urlEncode(sig) })).toBe(false);
  });

  it("fails when signed by a different phone, or the chain head doesn't match", async () => {
    const { manifest } = await sampleManifest();
    const other = await generateDeviceKey();
    expect(await verifyManifest(await signManifest(other.privateKey, manifest))).toBe(false);

    const { keys, manifest: m2 } = await sampleManifest();
    const badHead = { ...m2, chainHead: "c".repeat(64) };
    expect(await verifyManifest(await signManifest(keys.privateKey, badHead))).toBe(false);
  });

  it("returns false instead of throwing on garbage", async () => {
    const { keys, manifest } = await sampleManifest();
    const signed = await signManifest(keys.privateKey, manifest);
    expect(await verifyManifest({ ...signed, signature: "!!" })).toBe(false);
    expect(
      await verifyManifest({
        ...signed,
        manifest: { ...manifest, devicePublicKey: { ...manifest.devicePublicKey, x: "AA" } },
      }),
    ).toBe(false);
  });
});
