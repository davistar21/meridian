import { beforeAll, describe, expect, it } from "vitest";
import {
  type IssuerKeyPair,
  blind,
  blindSign,
  finalize,
  generateIssuerKey,
  generatePseudonym,
  verifyPseudonym,
} from "./blind";
import { bytesEqual } from "./encoding";

// RSA key generation is slow; share two keys across the file.
let ward3: IssuerKeyPair;
let ward4: IssuerKeyPair;
beforeAll(async () => {
  [ward3, ward4] = await Promise.all([generateIssuerKey(), generateIssuerKey()]);
}, 60_000);

async function issue(key: IssuerKeyPair, pseudonym = generatePseudonym()) {
  const { blindedMessage, inv } = await blind(pseudonym, key.publicKeySpki);
  const blindSignature = await blindSign(key.privateKeyPkcs8, blindedMessage);
  const signature = await finalize(pseudonym, key.publicKeySpki, blindSignature, inv);
  return { pseudonym, blindedMessage, blindSignature, signature };
}

describe("blind-signed pseudonyms (RFC 9474)", () => {
  it("round-trips: blind → server signs → unblind → verifies", async () => {
    const { pseudonym, signature } = await issue(ward3);
    expect(await verifyPseudonym(ward3.publicKeySpki, pseudonym, signature)).toBe(true);
    expect(signature.length).toBe(256);
  });

  it("the server never sees the pseudonym or the final signature", async () => {
    const { pseudonym, blindedMessage, blindSignature, signature } = await issue(ward3);
    expect(bytesEqual(blindedMessage.subarray(0, 32), pseudonym)).toBe(false);
    expect(bytesEqual(blindSignature, signature)).toBe(false);
    // Blinding the same pseudonym twice gives unrelated messages.
    const again = await blind(pseudonym, ward3.publicKeySpki);
    expect(bytesEqual(again.blindedMessage, blindedMessage)).toBe(false);
  });

  it("fails for a different pseudonym, a flipped signature byte, or another ward's key", async () => {
    const { pseudonym, signature } = await issue(ward3);
    expect(await verifyPseudonym(ward3.publicKeySpki, generatePseudonym(), signature)).toBe(false);

    const flipped = signature.slice();
    flipped[100] = (flipped[100] ?? 0) ^ 0x01;
    expect(await verifyPseudonym(ward3.publicKeySpki, pseudonym, flipped)).toBe(false);

    expect(await verifyPseudonym(ward4.publicKeySpki, pseudonym, signature)).toBe(false);
  });

  it("the phone detects a server that signs with the wrong key", async () => {
    const pseudonym = generatePseudonym();
    const { blindedMessage, inv } = await blind(pseudonym, ward3.publicKeySpki);
    // blindSign itself may refuse (the message can exceed ward 4's modulus); either way no credential.
    const wrong = await blindSign(ward4.privateKeyPkcs8, blindedMessage).catch(() => null);
    if (wrong) {
      await expect(finalize(pseudonym, ward3.publicKeySpki, wrong, inv)).rejects.toThrow();
    }
  });

  it("rejects pseudonyms that aren't 32 bytes, and never throws from verify", async () => {
    await expect(blind(new Uint8Array(16), ward3.publicKeySpki)).rejects.toThrow();
    expect(await verifyPseudonym(new Uint8Array(5), generatePseudonym(), new Uint8Array(256))).toBe(
      false,
    );
  });
});
