import "server-only";
import { b64urlDecode, b64urlEncode, toArrayBuffer, utf8 } from "@meridian/core";
import { env } from "../env";

/**
 * Encrypts issuer private keys at rest with AES-256-GCM under ISSUER_KEY_ENC_KEY.
 * The issuer key's ID is bound in as associated data, so a ciphertext copied
 * onto another row won't decrypt.
 */
export interface SealedKey {
  ciphertext: string;
  iv: string;
}

export function vaultKey(): Uint8Array {
  const raw = env().ISSUER_KEY_ENC_KEY;
  if (!raw) throw new Error("ISSUER_KEY_ENC_KEY is not set");
  return b64urlDecode(raw);
}

async function aesKey(key: Uint8Array, usage: KeyUsage): Promise<CryptoKey> {
  if (key.length !== 32) throw new Error("vault key must be 32 bytes");
  return crypto.subtle.importKey("raw", toArrayBuffer(key), "AES-GCM", false, [usage]);
}

export async function sealPrivateKey(
  key: Uint8Array,
  keyId: string,
  privateKey: Uint8Array,
): Promise<SealedKey> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: toArrayBuffer(utf8(keyId)) },
    await aesKey(key, "encrypt"),
    toArrayBuffer(privateKey),
  );
  return { ciphertext: b64urlEncode(new Uint8Array(ciphertext)), iv: b64urlEncode(iv) };
}

export async function openPrivateKey(
  key: Uint8Array,
  keyId: string,
  sealed: SealedKey,
): Promise<Uint8Array> {
  const plaintext = await crypto.subtle.decrypt(
    {
      name: "AES-GCM",
      iv: toArrayBuffer(b64urlDecode(sealed.iv)),
      additionalData: toArrayBuffer(utf8(keyId)),
    },
    await aesKey(key, "decrypt"),
    toArrayBuffer(b64urlDecode(sealed.ciphertext)),
  );
  return new Uint8Array(plaintext);
}
