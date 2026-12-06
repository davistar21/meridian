import { index, integer, pgEnum, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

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
