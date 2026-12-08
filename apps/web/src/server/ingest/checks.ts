import { type SignedManifest, verifyChain, verifyManifest } from "@meridian/core";
import { type ElectionWindow, isWithin } from "./window";

export type ManifestRejection =
  | "invalid_device_signature" // the phone's signature doesn't match the details
  | "chain_broken" // a video piece was changed, dropped or reordered (detail: piece index)
  | "bad_timestamps" // ends before it starts
  | "captured_outside_window"; // filmed outside the election window

export type ManifestCheck =
  { ok: true } | { ok: false; reason: ManifestRejection; detail?: string };

/** Checks that need no database: device signature, hash chain, capture times. */
export async function checkManifest(
  signed: SignedManifest,
  window: ElectionWindow,
): Promise<ManifestCheck> {
  if (!(await verifyManifest(signed))) return { ok: false, reason: "invalid_device_signature" };

  const chain = await verifyChain(signed.manifest.chunks);
  if (!chain.ok) {
    return { ok: false, reason: "chain_broken", detail: `chunk ${chain.failedIndex}` };
  }

  const started = new Date(signed.manifest.startedAt);
  const ended = new Date(signed.manifest.endedAt);
  if (ended.getTime() < started.getTime()) return { ok: false, reason: "bad_timestamps" };
  if (!isWithin(started, window.start, window.end) || !isWithin(ended, window.start, window.end)) {
    return { ok: false, reason: "captured_outside_window" };
  }
  return { ok: true };
}

/** |wall-clock duration - monotonic duration|: a large gap suggests the phone's clock was changed. */
export function clockJumpMs(signed: SignedManifest): number {
  const wall = Date.parse(signed.manifest.endedAt) - Date.parse(signed.manifest.startedAt);
  return Math.abs(wall - signed.manifest.monotonicDurationMs);
}
