import { hexEncode } from "./encoding";

/** SHA-256 of some bytes, using the platform's WebCrypto (browser or server). */
export async function sha256(bytes: Uint8Array): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", toArrayBuffer(bytes)));
}

/** SHA-256 as lowercase hex, matching the `Sha256Hex` primitive. */
export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  return hexEncode(await sha256(bytes));
}

/** WebCrypto wants a plain ArrayBuffer view; copy only when the input isn't one already. */
export function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  if (
    bytes.buffer instanceof ArrayBuffer &&
    bytes.byteOffset === 0 &&
    bytes.byteLength === bytes.buffer.byteLength
  ) {
    return bytes.buffer;
  }
  // Copy into a fresh array. Not bytes.slice(): on a Node Buffer that is a
  // view of the same (often pooled, larger) memory, so .buffer would hash
  // bytes that aren't ours.
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}
