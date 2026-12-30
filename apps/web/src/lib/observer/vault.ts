import { generateDeviceKey, type PseudonymCredential } from "@meridian/core";
import { idb, KV, OUTBOX } from "./idb";

/**
 * The observer's vault. Everything sensitive on the phone is encrypted with
 * one random AES-GCM data key. That key is stored twice, each copy wrapped by
 * a key derived from a PIN: the normal PIN and the duress PIN. Either PIN
 * unlocks the same data (so uploads keep working under duress), and the app
 * learns which one was used. Without a PIN the data key can't be recovered.
 */

export const PBKDF2_ITERATIONS = 310_000;
const PIN_PATTERN = /^\d{4,8}$/;

interface WrappedKey {
  salt: Uint8Array;
  iv: Uint8Array;
  wrapped: ArrayBuffer;
}

interface VaultRecord {
  version: 1;
  iterations: number;
  normal: WrappedKey;
  duress: WrappedKey;
}

export interface Sealed {
  iv: Uint8Array;
  data: ArrayBuffer;
}

export interface Unlocked {
  key: CryptoKey;
  /** True when the duress PIN opened the vault. */
  duress: boolean;
}

const random = (n: number) => crypto.getRandomValues(new Uint8Array(n));

async function pinKey(pin: string, salt: Uint8Array, iterations: number): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(pin),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt: salt as BufferSource, iterations },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["wrapKey", "unwrapKey"],
  );
}

async function wrap(dataKey: CryptoKey, pin: string, iterations: number): Promise<WrappedKey> {
  const salt = random(16);
  const iv = random(12);
  const kek = await pinKey(pin, salt, iterations);
  const wrapped = await crypto.subtle.wrapKey("raw", dataKey, kek, {
    name: "AES-GCM",
    iv: iv as BufferSource,
  });
  return { salt, iv, wrapped };
}

async function tryUnwrap(w: WrappedKey, pin: string, iterations: number) {
  try {
    const kek = await pinKey(pin, w.salt, iterations);
    // Not extractable: once unlocked, the data key can encrypt and decrypt but never be read out.
    return await crypto.subtle.unwrapKey(
      "raw",
      w.wrapped,
      kek,
      { name: "AES-GCM", iv: w.iv as BufferSource },
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"],
    );
  } catch {
    return null; // wrong PIN: AES-GCM authentication fails
  }
}

export function isValidPin(pin: string) {
  return PIN_PATTERN.test(pin);
}

export async function hasVault(): Promise<boolean> {
  return (await idb.get<VaultRecord>(KV, "vault")) !== undefined;
}

/** First run: make the data key and wrap it with each PIN. */
export async function createVault(
  pin: string,
  duressPin: string,
  iterations = PBKDF2_ITERATIONS,
): Promise<Unlocked> {
  if (!isValidPin(pin) || !isValidPin(duressPin)) throw new Error("PINs must be 4 to 8 digits");
  if (pin === duressPin) throw new Error("The two PINs must differ");

  const dataKey = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, true, [
    "encrypt",
    "decrypt",
  ]);
  const record: VaultRecord = {
    version: 1,
    iterations,
    normal: await wrap(dataKey, pin, iterations),
    duress: await wrap(dataKey, duressPin, iterations),
  };
  await idb.put(KV, record, "vault");

  const unlocked = await unlockVault(pin);
  if (!unlocked) throw new Error("Vault check failed");
  return unlocked;
}

/** Null when the PIN is wrong. Takes about a second on a low-end phone, by design. */
export async function unlockVault(pin: string): Promise<Unlocked | null> {
  const record = await idb.get<VaultRecord>(KV, "vault");
  if (!record || !isValidPin(pin)) return null;
  const normal = await tryUnwrap(record.normal, pin, record.iterations);
  if (normal) return { key: normal, duress: false };
  const duress = await tryUnwrap(record.duress, pin, record.iterations);
  return duress ? { key: duress, duress: true } : null;
}

/**
 * The phone's signing key for one ward on one election day, made on first use.
 *
 * Never one key for everything: its public half goes in every report, so a
 * shared key would link an observer's code names across wards and days. The
 * issuer key ID stands for the ward and day. Enrolling twice for the same ward
 * and day gets the same key, so one phone posing as two witnesses in an
 * incident still shows (the collusion flag).
 *
 * The keys can't be extracted, so they can't be sealed with the PIN. They sit
 * under random names, and only the sealed index says which ward each is for.
 */
export async function deviceKey(key: CryptoKey, issuerKeyId: string): Promise<CryptoKeyPair> {
  const sealed = await idb.get<Sealed>(KV, "deviceKeys");
  const index = sealed ? await openJson<Record<string, string>>(key, sealed) : {};
  const name = index[issuerKeyId];
  const known = name ? await idb.get<CryptoKeyPair>(KV, name) : undefined;
  if (known) return known;

  // Non-extractable ECDSA key; IndexedDB keeps it non-extractable.
  const pair = await generateDeviceKey();
  const fresh = `k:${crypto.randomUUID()}`;
  await idb.put(KV, pair, fresh);
  await idb.put(KV, await sealJson(key, { ...index, [issuerKeyId]: fresh }), "deviceKeys");
  // Older installs signed everything with this one key.
  await idb.delete(KV, "deviceKey");
  return pair;
}

export async function sealBytes(key: CryptoKey, bytes: ArrayBuffer | Uint8Array): Promise<Sealed> {
  const iv = random(12);
  const data = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: iv as BufferSource },
    key,
    bytes as BufferSource,
  );
  return { iv, data };
}

export async function openBytes(key: CryptoKey, sealed: Sealed): Promise<ArrayBuffer> {
  return crypto.subtle.decrypt(
    { name: "AES-GCM", iv: sealed.iv as BufferSource },
    key,
    sealed.data,
  );
}

export async function sealJson(key: CryptoKey, value: unknown): Promise<Sealed> {
  return sealBytes(key, new TextEncoder().encode(JSON.stringify(value)));
}

export async function openJson<T>(key: CryptoKey, sealed: Sealed): Promise<T> {
  return JSON.parse(new TextDecoder().decode(await openBytes(key, sealed))) as T;
}

/** One credential per ward the observer covers (ADR-004). */
export async function saveCredentials(key: CryptoKey, credentials: PseudonymCredential[]) {
  await idb.put(KV, await sealJson(key, credentials), "credentials");
  await idb.delete(KV, "credential");
}

/** Older installs kept a single credential; read it as a list of one. */
export async function loadCredentials(key: CryptoKey): Promise<PseudonymCredential[] | null> {
  const list = await idb.get<Sealed>(KV, "credentials");
  if (list) return openJson<PseudonymCredential[]>(key, list);
  const one = await loadCredential(key);
  return one ? [one] : null;
}

export async function saveCredential(key: CryptoKey, credential: PseudonymCredential) {
  await idb.put(KV, await sealJson(key, credential), "credential");
}

export async function loadCredential(key: CryptoKey): Promise<PseudonymCredential | null> {
  const sealed = await idb.get<Sealed>(KV, "credential");
  return sealed ? openJson<PseudonymCredential>(key, sealed) : null;
}

/** Remove everything this app stored on the phone. */
export async function wipeVault() {
  await idb.clear(KV);
  await idb.clear(OUTBOX);
}
