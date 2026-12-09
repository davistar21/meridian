import { index, pgEnum, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { incidents } from "./incidents";
import { users } from "./users";

export const evidencePackStatusEnum = pgEnum("evidence_pack_status", [
  "building",
  "ready",
  "failed",
]);

/**
 * One frozen snapshot of an incident's evidence. An incident may have many
 * packs; a pack never changes once ready. The certificate is signed at most
 * once, by recording the officer here and in the custody log; the zip itself
 * keeps its draft certificate and its hash.
 */
export const evidencePacks = pgTable(
  "evidence_packs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    incidentId: uuid("incident_id")
      .notNull()
      .references(() => incidents.id),
    status: evidencePackStatusEnum("status").notNull().default("building"),
    requestedBy: uuid("requested_by")
      .notNull()
      .references(() => users.id),
    blobKey: text("blob_key"),
    /** SHA-256 of the finished zip. */
    sha256: text("sha256"),
    failureReason: text("failure_reason"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    signedByUserId: uuid("signed_by_user_id").references(() => users.id),
    signedByName: text("signed_by_name"),
    signedByPosition: text("signed_by_position"),
    signedAt: timestamp("signed_at", { withTimezone: true }),
  },
  (t) => [index("evidence_packs_incident_idx").on(t.incidentId, t.createdAt)],
);
