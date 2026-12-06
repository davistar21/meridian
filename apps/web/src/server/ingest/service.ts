import "server-only";
import {
  AnalyseReportJob,
  IncidentReportSnapshot,
  type ReportStatus,
  type SubmitReportRequest,
  VerifyMediaJob,
  canonicalJson,
  jwkThumbprint,
  sha256Hex,
  utf8,
} from "@meridian/core";
import { and, count, eq, inArray, isNull, sql } from "drizzle-orm";
import type { Db } from "../db/client";
import { reports, uploads, wards } from "../db/schema";
import { assignReportToIncidentInTx } from "../incidents/cluster";
import { enqueue } from "../jobs/enqueue";
import type { BlobStore } from "../storage/blob";
import { checkManifest, clockJumpMs } from "./checks";
import { checkCredential } from "./credential";
import { findPlace } from "./place";
import { recordRejection } from "./rejections";
import { checkSlots } from "./slots";

/** Per pseudonym (one ward, one day). PRD B8. */
export const MAX_REPORTS_PER_PSEUDONYM = 50;

export interface SubmitResult {
  reportId: string;
  status: ReportStatus;
  rejectionReason: string | null;
}

/** Thrown inside the transaction when another request used a slot first. */
class SlotRace extends Error {}

/**
 * Accept or refuse one report. Refusals are a normal answer
 * ({ status: "rejected", rejectionReason }), so the phone treats them as final
 * (decided 6 Dec 2026). A re-sent copy of an accepted report returns the first
 * result. Never logs the request.
 */
export async function submitReport(
  db: Db,
  store: BlobStore,
  input: SubmitReportRequest,
  now: Date = new Date(),
): Promise<SubmitResult> {
  const { manifest } = input.signedManifest;

  const cred = await checkCredential(db, input.credential, now);
  const reject = async (reason: string, detail?: string): Promise<SubmitResult> => ({
    reportId: await recordRejection(db, reason, cred.pseudonymHash, detail),
    status: "rejected",
    rejectionReason: reason,
  });
  if (!cred.ok) return reject(cred.reason);

  const manifestHash = await sha256Hex(utf8(canonicalJson(manifest)));
  const duplicate = await findDuplicate(db, manifestHash, cred.pseudonymHash);
  if (duplicate) return duplicate;

  const [sent] = await db
    .select({ n: count() })
    .from(reports)
    .where(eq(reports.pseudonymHash, cred.pseudonymHash));
  if ((sent?.n ?? 0) >= MAX_REPORTS_PER_PSEUDONYM) return reject("rate_limited");

  const checked = await checkManifest(input.signedManifest, cred.window);
  if (!checked.ok) return reject(checked.reason, checked.detail);

  const place = await findPlace(db, manifest.placeId);
  if (!place) return reject("unknown_place");
  if (place.wardId !== input.credential.wardId) return reject("place_outside_ward");

  const keys = {
    media: input.mediaBlobKey,
    sensorLog: input.sensorLogBlobKey,
    voiceNote: input.note?.voiceNoteBlobKey,
  };
  const slots = await checkSlots(db, store, cred.pseudonymHash, input.signedManifest, keys);
  if (!slots.ok) return reject(slots.reason, slots.detail);

  const deviceThumbprint = await jwkThumbprint(manifest.devicePublicKey);
  const distanceToWardM = await distanceToWardCentroid(
    db,
    input.credential.wardId,
    manifest.location,
  );

  try {
    const reportId = await db.transaction(async (tx) => {
      const [row] = await tx
        .insert(reports)
        .values({
          status: "verified",
          pseudonym: input.credential.pseudonym,
          pseudonymSignature: input.credential.signature,
          pseudonymHash: cred.pseudonymHash,
          issuerKeyId: cred.issuerKeyId,
          wardId: input.credential.wardId,
          electionDate: input.credential.electionDate,
          placeId: manifest.placeId,
          deviceThumbprint,
          signedManifest: input.signedManifest,
          manifestHash,
          mediaBlobKey: keys.media,
          sensorLogBlobKey: keys.sensorLog,
          voiceNoteBlobKey: keys.voiceNote ?? null,
          noteText: input.note?.text ?? null,
          duress: input.duress,
          capturedAt: new Date(manifest.startedAt),
        })
        .returning({ id: reports.id });
      if (!row) throw new Error("report insert failed");

      const blobKeys = [keys.media, keys.sensorLog, ...(keys.voiceNote ? [keys.voiceNote] : [])];
      const claimed = await tx
        .update(uploads)
        .set({ usedByReportId: row.id })
        .where(and(inArray(uploads.blobKey, blobKeys), isNull(uploads.usedByReportId)))
        .returning({ blobKey: uploads.blobKey, kind: uploads.kind, mimeType: uploads.mimeType });
      if (claimed.length !== blobKeys.length) throw new SlotRace();

      await assignReportToIncidentInTx(
        tx,
        IncidentReportSnapshot.parse({
          reportId: row.id,
          status: "verified",
          captureType: manifest.captureType,
          capturedAt: manifest.startedAt,
          wardId: input.credential.wardId,
          placeId: manifest.placeId,
          location: manifest.location
            ? {
                point: { lat: manifest.location.lat, lng: manifest.location.lng },
                accuracyM: manifest.location.accuracyM,
              }
            : null,
          observerType: manifest.observerType,
          liveness: null,
          classifier: null,
          duress: input.duress,
          pseudonymHash: cred.pseudonymHash,
          deviceThumbprint,
          mediaBlobKey: keys.media,
        }),
      );

      const verifyMediaJobId = await enqueue(
        tx,
        "verify_media",
        VerifyMediaJob.parse({
          media: {
            blobKey: keys.media,
            sha256: manifest.media.sha256,
            byteLength: manifest.media.byteLength,
          },
          chunks: manifest.chunks.map((c) => ({
            index: c.index,
            byteLength: c.byteLength,
            mediaSha256: c.mediaSha256,
          })),
          sensorLogBlobKey: keys.sensorLog,
          sensorLogSha256: manifest.sensorLog.sha256,
          sensorLogByteLength: manifest.sensorLog.byteLength,
        }),
      );

      const voiceSlot = claimed.find((c) => c.kind === "voice_note");
      const analyseReportJobId = await enqueue(
        tx,
        "analyse_report",
        AnalyseReportJob.parse({
          reportId: row.id,
          captureType: manifest.captureType,
          media: { blobKey: keys.media, mimeType: manifest.mimeType },
          sensorLogBlobKey: keys.sensorLog,
          ...(voiceSlot
            ? { voiceNote: { blobKey: voiceSlot.blobKey, mimeType: voiceSlot.mimeType } }
            : {}),
          ...(input.note?.text ? { note: input.note.text } : {}),
          observerType: manifest.observerType,
          context: {
            distanceToWardM,
            capturedAt: manifest.startedAt,
            electionWindow: {
              start: cred.window.start.toISOString(),
              end: cred.window.end.toISOString(),
            },
            clockJumpMs: clockJumpMs(input.signedManifest),
          },
        }),
      );

      await tx
        .update(reports)
        .set({ verifyMediaJobId, analyseReportJobId })
        .where(eq(reports.id, row.id));
      return row.id;
    });
    return { reportId, status: "verified", rejectionReason: null };
  } catch (err) {
    if (err instanceof SlotRace)
      return reject("media_missing", "a file was used by another report");
    // Two copies of one report arriving at the same moment: the second hits the unique index.
    const duplicateNow = await findDuplicate(db, manifestHash, cred.pseudonymHash);
    if (duplicateNow) return duplicateNow;
    throw err;
  }
}

async function findDuplicate(
  db: Db,
  manifestHash: string,
  pseudonymHash: string,
): Promise<SubmitResult | null> {
  const [existing] = await db
    .select({
      id: reports.id,
      status: reports.status,
      reason: reports.rejectionReason,
      ph: reports.pseudonymHash,
    })
    .from(reports)
    .where(eq(reports.manifestHash, manifestHash));
  if (!existing || existing.ph !== pseudonymHash) return null;
  return {
    reportId: existing.id,
    status: existing.status,
    rejectionReason: existing.reason,
  };
}

/** Metres from the GPS fix to the ward's centroid; never the point itself (worker context). */
async function distanceToWardCentroid(
  db: Db,
  wardId: string,
  location: { lat: number; lng: number } | null,
): Promise<number | null> {
  if (!location) return null;
  const [row] = await db
    .select({
      m: sql<number>`ST_Distance(${wards.centroid}::geography, ST_SetSRID(ST_MakePoint(${location.lng}, ${location.lat}), 4326)::geography)`,
    })
    .from(wards)
    .where(eq(wards.id, wardId));
  return row ? Number(row.m) : null;
}
