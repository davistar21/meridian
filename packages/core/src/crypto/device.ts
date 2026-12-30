import type { EcP256PublicJwk } from "../primitives";
import { b64urlDecode, b64urlEncode, utf8 } from "./encoding";
import { sha256, toArrayBuffer } from "./hash";
import { canonicalJson } from "./jcs";

const ECDSA_P256 = { name: "ECDSA", namedCurve: "P-256" } as const;
const ECDSA_SHA256 = { name: "ECDSA", hash: "SHA-256" } as const;

/**
 * A capture-signing key. The phone makes one per ward per election day. The private half is NOT extractable: it can
 * sign on this device but can never be read out, so a stolen export can't forge reports.
 * Store the returned CryptoKeyPair in IndexedDB (structured clone keeps it non-extractable).
 */
export function generateDeviceKey(): Promise<CryptoKeyPair> {
  return crypto.subtle.generateKey(ECDSA_P256, false, ["sign", "verify"]);
}

/** The public half as a minimal JWK, ready for `CaptureManifest.devicePublicKey`. */
export async function exportPublicJwk(publicKey: CryptoKey): Promise<EcP256PublicJwk> {
  const jwk = await crypto.subtle.exportKey("jwk", publicKey);
  if (jwk.kty !== "EC" || jwk.crv !== "P-256" || !jwk.x || !jwk.y) {
    throw new Error("exportPublicJwk: not a P-256 public key");
  }
  return { kty: "EC", crv: "P-256", x: jwk.x, y: jwk.y };
}

/**
 * RFC 7638 thumbprint: a stable ID for a device key that says nothing about its owner.
 * Phones use a new key for each ward and day, so it can't link reports across them.
 * Ingest stores this with each report; the collusion flag compares them.
 */
export async function jwkThumbprint(jwk: EcP256PublicJwk): Promise<string> {
  const members = canonicalJson({ crv: jwk.crv, kty: jwk.kty, x: jwk.x, y: jwk.y });
  return b64urlEncode(await sha256(utf8(members)));
}

/** What a manifest must contain for signing and verification. */
export interface SignableManifest {
  devicePublicKey: EcP256PublicJwk;
  chunks: readonly { chainHash: string }[];
  chainHead: string;
}

export interface Signed<M> {
  manifest: M;
  /** ECDSA P-256 / SHA-256 over JCS(manifest), IEEE P1363 (64 bytes), base64url. */
  signature: string;
}

/** Sign JCS(manifest) with the device's private key. */
export async function signManifest<M extends SignableManifest>(
  privateKey: CryptoKey,
  manifest: M,
): Promise<Signed<M>> {
  const signature = await crypto.subtle.sign(
    ECDSA_SHA256,
    privateKey,
    toArrayBuffer(utf8(canonicalJson(manifest))),
  );
  return { manifest, signature: b64urlEncode(new Uint8Array(signature)) };
}

/**
 * True only if the chain head matches the last chunk and the signature over
 * JCS(manifest) is valid for the manifest's own device key. Never throws on bad input.
 * (Call verifyChain separately to check every link.)
 */
export async function verifyManifest(signed: Signed<SignableManifest>): Promise<boolean> {
  try {
    const { manifest, signature } = signed;
    const last = manifest.chunks.at(-1);
    if (!last || last.chainHash !== manifest.chainHead) return false;
    const publicKey = await crypto.subtle.importKey(
      "jwk",
      { ...manifest.devicePublicKey, ext: true },
      ECDSA_P256,
      false,
      ["verify"],
    );
    const sig = b64urlDecode(signature);
    if (sig.length !== 64) return false;
    return await crypto.subtle.verify(
      ECDSA_SHA256,
      publicKey,
      toArrayBuffer(sig),
      toArrayBuffer(utf8(canonicalJson(manifest))),
    );
  } catch {
    return false;
  }
}
