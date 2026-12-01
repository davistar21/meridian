import { createHmac, timingSafeEqual } from "node:crypto";

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const DEFAULT_STEP_SECONDS = 30;
const DEFAULT_DIGITS = 6;

/** RFC 4648 base32 without padding, as authenticator apps show secrets. */
export function base32Encode(bytes: Buffer): string {
  let bits = 0;
  let value = 0;
  let encoded = "";
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      encoded += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) encoded += ALPHABET[(value << (5 - bits)) & 31];
  return encoded;
}

/** RFC 4648 base32 without padding. Authenticator apps show secrets this way. */
export function base32Decode(input: string): Buffer {
  const cleaned = input.replace(/\s+/g, "").replace(/=+$/, "").toUpperCase();
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const char of cleaned) {
    const index = ALPHABET.indexOf(char);
    if (index === -1) throw new Error("Invalid base32 secret");
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

/**
 * RFC 6238 TOTP (HMAC-SHA1, 30s steps, 6 digits). Implemented here so staff
 * auth has no dependency on an authenticator library and is testable against
 * the RFC vectors.
 */
export function totpCode(
  secret: string,
  nowMs: number = Date.now(),
  stepSeconds: number = DEFAULT_STEP_SECONDS,
  digits: number = DEFAULT_DIGITS,
): string {
  const counter = Math.floor(nowMs / 1000 / stepSeconds);
  const buffer = Buffer.alloc(8);
  buffer.writeBigUInt64BE(BigInt(counter));
  const digest = createHmac("sha1", base32Decode(secret)).update(buffer).digest();
  const offset = (digest[digest.length - 1] ?? 0) & 0x0f;
  const binary = (digest.readUInt32BE(offset) & 0x7fffffff) % 10 ** digits;
  return String(binary).padStart(digits, "0");
}

/**
 * Accept the current code and one step either side, which tolerates clock
 * drift without widening the window much. Malformed codes/secrets are false.
 */
export function verifyTotp(
  secret: string,
  code: string,
  nowMs: number = Date.now(),
  stepSeconds: number = DEFAULT_STEP_SECONDS,
): boolean {
  if (!/^\d{6}$/.test(code)) return false;
  try {
    for (let offset = -1; offset <= 1; offset++) {
      const expected = totpCode(secret, nowMs + offset * stepSeconds * 1000, stepSeconds);
      if (timingSafeEqual(Buffer.from(expected), Buffer.from(code))) return true;
    }
  } catch {
    return false;
  }
  return false;
}
