import type { ReportStatus, SignedManifest } from "@meridian/core";
import {
  boolean,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { wards } from "./geo";
import { issuerKeys } from "./trust";

export const uploadKindEnum = pgEnum("upload_kind", ["media", "sensor_log", "voice_note"]);

/**
 * Every upload slot ("locker") handed to a phone. The blob key is random and
 * says nothing about the observer. A report may only use slots issued to the
 * same pseudonym, each exactly once.
 */
export const uploads = pgTable(
  "uploads",
  {
    blobKey: text("blob_key").primaryKey(),
    kind: uploadKindEnum("kind").notNull(),
    /** SHA-256 of the pseudonym, never the pseudonym itself. */
    pseudonymHash: text("pseudonym_hash").notNull(),
    declaredSha256: text("declared_sha256").notNull(),
    declaredByteLength: integer("declared_byte_length").notNull(),
    mimeType: text("mime_type").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedByReportId: uuid("used_by_report_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("uploads_pseudonym_idx").on(t.pseudonymHash)],
);

/**
 * The official record of every accepted report (evidence packs are built from
 * here; `incident_reports` is only the dashboard's projection).
 *
 * Holds the pseudonym and its blind signature so a pack can prove offline that
 * the report came from an accredited observer (decided 6 Dec 2026). Neither is
 * ever logged, sent to the worker, or shown in the dashboard.
 */
export const reports = pgTable(
  "reports",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    status: text("status").$type<ReportStatus>().notNull(),
    rejectionReason: text("rejection_reason"),
    pseudonym: text("pseudonym").notNull(),
    pseudonymSignature: text("pseudonym_signature").notNull(),
    pseudonymHash: text("pseudonym_hash").notNull(),
    issuerKeyId: text("issuer_key_id")
      .notNull()
      .references(() => issuerKeys.id),
    wardId: uuid("ward_id")
      .notNull()
      .references(() => wards.id),
    electionDate: date("election_date", { mode: "string" }).notNull(),
    /** Polling unit or collation centre from the signed manifest. */
    placeId: uuid("place_id").notNull(),
    /** RFC 7638 thumbprint of the device key (collusion flag). */
    deviceThumbprint: text("device_thumbprint").notNull(),
    /** The manifest and device signature exactly as received. */
    signedManifest: jsonb("signed_manifest").$type<SignedManifest>().notNull(),
    /** SHA-256 of JCS(manifest). Unique: a re-sent copy of the same report returns the first result. */
    manifestHash: text("manifest_hash").notNull(),
    mediaBlobKey: text("media_blob_key").notNull(),
    sensorLogBlobKey: text("sensor_log_blob_key").notNull(),
    voiceNoteBlobKey: text("voice_note_blob_key"),
    noteText: text("note_text"),
    duress: boolean("duress").notNull().default(false),
    capturedAt: timestamp("captured_at", { withTimezone: true }).notNull(),
    receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
    verifyMediaJobId: uuid("verify_media_job_id"),
    analyseReportJobId: uuid("analyse_report_job_id"),
  },
  (t) => [
    index("reports_pseudonym_idx").on(t.pseudonymHash),
    uniqueIndex("reports_manifest_hash_unique").on(t.manifestHash),
    index("reports_status_idx").on(t.status),
  ],
);

/**
 * A small record of every refused submission (decided 6 Dec 2026): the reason,
 * an optional short detail such as the failing chunk index, the time, and the
 * pseudonym hash when one could be computed. Never the manifest, note or media.
 */
export const reportRejections = pgTable(
  "report_rejections",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    reason: text("reason").notNull(),
    detail: text("detail"),
    pseudonymHash: text("pseudonym_hash"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("report_rejections_pseudonym_idx").on(t.pseudonymHash)],
);
