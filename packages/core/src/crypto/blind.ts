import { RSABSSA } from "@cloudflare/blindrsa-ts";
import { toArrayBuffer } from "./hash";

/**
 * Anonymous pseudonyms via RSA blind signatures (RFC 9474), RSABSSA-SHA384-PSS-Deterministic.
 *
 * The phone makes a random pseudonym, blinds it, and sends only the blinded
 * message. The server signs it blind, so it can later recognise its own
 * signature but never learns which pseudonym it signed (ADR 003).
 *
 * Deterministic variant: the signed message IS the pseudonym. That's safe here
 * because the pseudonym is already 32 random bytes, and it keeps
 * `PseudonymCredential` to just { pseudonym, signature }.
 */
const suite = () => RSABSSA.SHA384.PSS.Deterministic();

const RSA_PSS_SHA384 = { name: "RSA-PSS", hash: "SHA-384" } as const;
export const ISSUER_MODULUS_BITS = 2048;
export const PSEUDONYM_BYTES = 32;

export interface IssuerKeyPair {
  /** Public half, SubjectPublicKeyInfo DER. Published via GET /api/issuer-keys/:id. */
  publicKeySpki: Uint8Array;
  /** Private half, PKCS#8 DER. Encrypt before storing; never log. */
  privateKeyPkcs8: Uint8Array;
}

/** Server: one key pair per ward per election date. */
export async function generateIssuerKey(): Promise<IssuerKeyPair> {
  const { publicKey, privateKey } = await suite().generateKey({
    modulusLength: ISSUER_MODULUS_BITS,
    publicExponent: Uint8Array.from([1, 0, 1]),
  });
  return {
    publicKeySpki: new Uint8Array(await crypto.subtle.exportKey("spki", publicKey)),
    privateKeyPkcs8: new Uint8Array(await crypto.subtle.exportKey("pkcs8", privateKey)),
  };
}

/** Phone: a fresh random pseudonym (keep it on the device). */
export function generatePseudonym(): Uint8Array {
  return crypto.getRandomValues(new Uint8Array(PSEUDONYM_BYTES));
}

/**
 * Phone: blind the pseudonym for the ward's issuer key. Send `blindedMessage`;
 * keep `inv` on the device until finalize.
 */
export async function blind(
  pseudonym: Uint8Array,
  issuerPublicKeySpki: Uint8Array,
): Promise<{ blindedMessage: Uint8Array; inv: Uint8Array }> {
  assertPseudonym(pseudonym);
  const s = suite();
  const { blindedMsg, inv } = await s.blind(
    await importPublic(issuerPublicKeySpki),
    s.prepare(pseudonym),
  );
  return { blindedMessage: blindedMsg, inv };
}

/** Server: sign the blinded message. It cannot see the pseudonym inside. */
export async function blindSign(
  issuerPrivateKeyPkcs8: Uint8Array,
  blindedMessage: Uint8Array,
): Promise<Uint8Array> {
  const privateKey = await crypto.subtle.importKey(
    "pkcs8",
    toArrayBuffer(issuerPrivateKeyPkcs8),
    RSA_PSS_SHA384,
    true,
    ["sign"],
  );
  return suite().blindSign(privateKey, blindedMessage);
}

/**
 * Phone: unblind the server's answer into a normal signature on the pseudonym.
 * Throws if the server's answer is not a valid signature (a misbehaving server).
 */
export async function finalize(
  pseudonym: Uint8Array,
  issuerPublicKeySpki: Uint8Array,
  blindSignature: Uint8Array,
  inv: Uint8Array,
): Promise<Uint8Array> {
  assertPseudonym(pseudonym);
  const s = suite();
  return s.finalize(
    await importPublic(issuerPublicKeySpki),
    s.prepare(pseudonym),
    blindSignature,
    inv,
  );
}

/** Anyone: is this a genuine pseudonym signed by this issuer key? Never throws. */
export async function verifyPseudonym(
  issuerPublicKeySpki: Uint8Array,
  pseudonym: Uint8Array,
  signature: Uint8Array,
): Promise<boolean> {
  try {
    if (pseudonym.length !== PSEUDONYM_BYTES) return false;
    const s = suite();
    return await s.verify(await importPublic(issuerPublicKeySpki), signature, s.prepare(pseudonym));
  } catch {
    return false;
  }
}

function importPublic(spki: Uint8Array): Promise<CryptoKey> {
  // Extractable because the library reads the modulus out of the key.
  return crypto.subtle.importKey("spki", toArrayBuffer(spki), RSA_PSS_SHA384, true, ["verify"]);
}

function assertPseudonym(pseudonym: Uint8Array): void {
  if (pseudonym.length !== PSEUDONYM_BYTES) {
    throw new Error(`Pseudonym must be ${PSEUDONYM_BYTES} bytes`);
  }
}
