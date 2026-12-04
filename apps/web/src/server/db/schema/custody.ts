import { bigserial, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

/**
 * Append-only custody log: who viewed or did what to evidence, and when.
 *
 * Each row stores the previous row's hash, and
 *   hash = SHA256(prev_hash || JCS({ at, actorUserId, action, subject }))
 * so editing or removing any row breaks every hash after it. A trigger
 * (migration 0004) also refuses UPDATE, DELETE and TRUNCATE.
 *
 * `actor_user_id` has no foreign key on purpose: staff are disabled, not
 * deleted, and a cascading delete must never reach this table.
 * `subject` holds IDs only: never locations, pseudonyms, media keys or other PII.
 */
export const custodyLog = pgTable(
  "custody_log",
  {
    seq: bigserial("seq", { mode: "number" }).primaryKey(),
    at: timestamp("at", { withTimezone: true }).notNull(),
    actorUserId: uuid("actor_user_id"),
    action: text("action").notNull(),
    subject: jsonb("subject").notNull(),
    prevHash: text("prev_hash").notNull(),
    hash: text("hash").notNull(),
  },
  (t) => [uniqueIndex("custody_log_hash_unique").on(t.hash)],
);
