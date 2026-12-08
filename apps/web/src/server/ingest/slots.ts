import "server-only";
import type { SignedManifest } from "@meridian/core";
import { inArray } from "drizzle-orm";
import type { Db } from "../db/client";
import { uploads } from "../db/schema";
import type { BlobStore } from "../storage/blob";

export type SlotRejection =
  | "media_missing" // not our slot, already used, wrong kind, or not in storage
  | "media_mismatch"; // size or hash differs from the signed manifest

export type SlotCheck = { ok: true } | { ok: false; reason: SlotRejection; detail: string };

interface Wanted {
  key: string;
  kind: "media" | "sensor_log" | "voice_note";
  /** From the signed manifest; voice notes aren't in the manifest. */
  expected?: { sha256: string; byteLength: number };
}

/**
 * Every file a report names must sit in a slot issued to the same pseudonym,
 * be unused, match the signed manifest, and actually exist in storage at the
 * declared size. (The worker later re-hashes the bytes: verify_media.)
 */
export async function checkSlots(
  db: Db,
  store: BlobStore,
  pseudonymHash: string,
  signed: SignedManifest,
  keys: { media: string; sensorLog: string; voiceNote?: string | undefined },
): Promise<SlotCheck> {
  const wanted: Wanted[] = [
    { key: keys.media, kind: "media", expected: signed.manifest.media },
    { key: keys.sensorLog, kind: "sensor_log", expected: signed.manifest.sensorLog },
    ...(keys.voiceNote ? [{ key: keys.voiceNote, kind: "voice_note" as const }] : []),
  ];
  const rows = await db
    .select()
    .from(uploads)
    .where(
      inArray(
        uploads.blobKey,
        wanted.map((w) => w.key),
      ),
    );
  const byKey = new Map(rows.map((r) => [r.blobKey, r]));

  for (const w of wanted) {
    const slot = byKey.get(w.key);
    const missing = (why: string): SlotCheck => ({
      ok: false,
      reason: "media_missing",
      detail: `${w.kind}: ${why}`,
    });
    if (!slot || slot.pseudonymHash !== pseudonymHash)
      return missing("not an upload slot for this code name");
    if (slot.kind !== w.kind) return missing("slot is for a different kind of file");
    if (slot.usedByReportId) return missing("already used by another report");
    if (
      w.expected &&
      (slot.declaredSha256 !== w.expected.sha256 ||
        slot.declaredByteLength !== w.expected.byteLength)
    ) {
      return {
        ok: false,
        reason: "media_mismatch",
        detail: `${w.kind}: differs from the signed details`,
      };
    }
    const stored = await store.head(w.key);
    if (!stored) return missing("not uploaded");
    if (stored.byteLength !== slot.declaredByteLength) {
      return { ok: false, reason: "media_mismatch", detail: `${w.kind}: stored size differs` };
    }
  }
  return { ok: true };
}
