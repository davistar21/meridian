import { concatBytes, hexDecode, hexEncode } from "./encoding";
import { sha256 } from "./hash";

/** The chain starts from 32 zero bytes. */
export const ZERO_HASH: Uint8Array = new Uint8Array(32);

/**
 * One link of the capture chain:
 * chainHash_i = SHA256(chainHash_{i-1} || mediaSha256_i || sensorDigest_i), over raw bytes.
 * The phone calls this once per 2-second chunk (or once for a photo).
 */
export async function chainStep(
  prev: Uint8Array,
  mediaSha256: string,
  sensorDigest: string,
): Promise<Uint8Array> {
  if (prev.length !== 32) throw new Error("chainStep: previous hash must be 32 bytes");
  return sha256(concatBytes(prev, hexDecode32(mediaSha256), hexDecode32(sensorDigest)));
}

export interface ChainLink {
  index: number;
  mediaSha256: string;
  sensorDigest: string;
  chainHash: string;
}

export type ChainResult =
  | { ok: true; head: string }
  | { ok: false; failedIndex: number; reason: "out_of_order" | "hash_mismatch" | "empty" };

/** Recompute every link; report the first chunk that doesn't match. */
export async function verifyChain(chunks: readonly ChainLink[]): Promise<ChainResult> {
  if (chunks.length === 0) return { ok: false, failedIndex: 0, reason: "empty" };
  let prev = ZERO_HASH;
  for (const [i, chunk] of chunks.entries()) {
    if (chunk.index !== i) return { ok: false, failedIndex: i, reason: "out_of_order" };
    let next: Uint8Array;
    try {
      next = await chainStep(prev, chunk.mediaSha256, chunk.sensorDigest);
    } catch {
      return { ok: false, failedIndex: i, reason: "hash_mismatch" };
    }
    if (hexEncode(next) !== chunk.chainHash) {
      return { ok: false, failedIndex: i, reason: "hash_mismatch" };
    }
    prev = next;
  }
  return { ok: true, head: hexEncode(prev) };
}

function hexDecode32(hex: string): Uint8Array {
  if (!/^[0-9a-f]{64}$/.test(hex)) throw new Error("chainStep: expected a lowercase hex SHA-256");
  return hexDecode(hex);
}
