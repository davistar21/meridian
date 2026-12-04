import { combine, split } from "shamir-secret-sharing";
import type { Custodian } from "../enums";
import { b64urlDecode, b64urlEncode, utf8, utf8Decode } from "./encoding";
import { toArrayBuffer } from "./hash";
import { canonicalJson } from "./jcs";

/**
 * Identity escrow (PRD F1): the observer's real identity is encrypted with a
 * one-off key, the key is split 2-of-3 (Shamir), and each piece is encrypted
 * to one custodian. Any two custodians together can open it; no one alone can,
 * and the server only ever stores the sealed result.
 *
 * Runs in the accreditation officer's browser (seal) and in the offline
 * unseal CLI (unseal). Never on the server with real data.
 */

const SCHEME_VERSION = 1;
const AAD = utf8("meridian-escrow-v1");
const RSA_OAEP_SHA256 = { name: "RSA-OAEP", hash: "SHA-256" } as const;
export const CUSTODIAN_MODULUS_BITS = 3072;

export interface CustodianPublicKey {
  custodian: Custodian;
  custodianKeyId: string;
  /** RSA-OAEP SHA-256 public key, SubjectPublicKeyInfo DER. */
  publicKeySpki: Uint8Array;
}

/** Matches `RegisterObserverRequest.escrow`. */
export interface SealedIdentity {
  schemeVersion: 1;
  ciphertext: string;
  iv: string;
  shares: { custodian: Custodian; custodianKeyId: string; encryptedShare: string }[];
}

/** Custodian key ceremony (offline): make a key pair; keep the private half off any server. */
export async function generateCustodianKey(): Promise<{
  publicKeySpki: Uint8Array;
  privateKeyPkcs8: Uint8Array;
}> {
  const { publicKey, privateKey } = await crypto.subtle.generateKey(
    {
      ...RSA_OAEP_SHA256,
      modulusLength: CUSTODIAN_MODULUS_BITS,
      publicExponent: Uint8Array.from([1, 0, 1]),
    },
    true,
    ["encrypt", "decrypt"],
  );
  return {
    publicKeySpki: new Uint8Array(await crypto.subtle.exportKey("spki", publicKey)),
    privateKeyPkcs8: new Uint8Array(await crypto.subtle.exportKey("pkcs8", privateKey)),
  };
}

/** Officer's browser: seal an identity for custodians A, B and C. */
export async function sealIdentity(
  identity: Record<string, unknown>,
  custodians: readonly CustodianPublicKey[],
): Promise<SealedIdentity> {
  const names = custodians.map((c) => c.custodian).sort();
  if (names.join() !== "A,B,C") throw new Error("sealIdentity: need exactly custodians A, B and C");

  const dataKey = crypto.getRandomValues(new Uint8Array(32));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  try {
    const aesKey = await crypto.subtle.importKey("raw", dataKey, "AES-GCM", false, ["encrypt"]);
    const ciphertext = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv, additionalData: toArrayBuffer(AAD) },
      aesKey,
      toArrayBuffer(utf8(canonicalJson(identity))),
    );
    const pieces = await split(dataKey, 3, 2);
    const shares = await Promise.all(
      custodians.map(async (c, i) => {
        const piece = pieces[i];
        if (!piece) throw new Error("sealIdentity: missing share");
        const publicKey = await crypto.subtle.importKey(
          "spki",
          toArrayBuffer(c.publicKeySpki),
          RSA_OAEP_SHA256,
          false,
          ["encrypt"],
        );
        const encrypted = await crypto.subtle.encrypt(
          RSA_OAEP_SHA256,
          publicKey,
          toArrayBuffer(piece),
        );
        piece.fill(0);
        return {
          custodian: c.custodian,
          custodianKeyId: c.custodianKeyId,
          encryptedShare: b64urlEncode(new Uint8Array(encrypted)),
        };
      }),
    );
    return {
      schemeVersion: SCHEME_VERSION,
      ciphertext: b64urlEncode(new Uint8Array(ciphertext)),
      iv: b64urlEncode(iv),
      shares,
    };
  } finally {
    dataKey.fill(0);
  }
}

/** Custodian's machine (unseal CLI): open your own share with your private key. */
export async function decryptShare(
  custodianPrivateKeyPkcs8: Uint8Array,
  encryptedShare: string,
): Promise<Uint8Array> {
  const privateKey = await crypto.subtle.importKey(
    "pkcs8",
    toArrayBuffer(custodianPrivateKeyPkcs8),
    RSA_OAEP_SHA256,
    false,
    ["decrypt"],
  );
  return new Uint8Array(
    await crypto.subtle.decrypt(
      RSA_OAEP_SHA256,
      privateKey,
      toArrayBuffer(b64urlDecode(encryptedShare)),
    ),
  );
}

/**
 * Unseal CLI: rebuild the key from two opened shares and decrypt the identity.
 * Throws if the shares are wrong or anything in the sealed record was altered.
 */
export async function unsealIdentity(
  sealed: Pick<SealedIdentity, "schemeVersion" | "ciphertext" | "iv">,
  decryptedShares: readonly Uint8Array[],
): Promise<Record<string, unknown>> {
  if (sealed.schemeVersion !== SCHEME_VERSION) throw new Error("unsealIdentity: unknown scheme");
  if (decryptedShares.length < 2) throw new Error("unsealIdentity: need two shares");
  const dataKey = await combine([...decryptedShares]);
  try {
    const aesKey = await crypto.subtle.importKey("raw", toArrayBuffer(dataKey), "AES-GCM", false, [
      "decrypt",
    ]);
    const plaintext = await crypto.subtle.decrypt(
      {
        name: "AES-GCM",
        iv: toArrayBuffer(b64urlDecode(sealed.iv)),
        additionalData: toArrayBuffer(AAD),
      },
      aesKey,
      toArrayBuffer(b64urlDecode(sealed.ciphertext)),
    );
    return JSON.parse(utf8Decode(new Uint8Array(plaintext))) as Record<string, unknown>;
  } catch {
    throw new Error("unsealIdentity: wrong shares or tampered record");
  } finally {
    dataKey.fill(0);
  }
}
