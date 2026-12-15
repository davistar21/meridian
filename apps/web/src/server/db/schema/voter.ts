import type { ClaimVerdict } from "@meridian/core";
import { index, integer, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { users } from "./users";

/**
 * Claims voters asked us to check, one row per distinct wording. Contact
 * details and ID numbers are stripped before this point, and nothing here
 * says who sent it. Questions are never stored.
 */
export const voterClaims = pgTable(
  "voter_claims",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    text: text("text").notNull(),
    /** claimKey(text): the same words in the same order. */
    key: text("key").notNull().unique(),
    timesSeen: integer("times_seen").notNull().default(1),
    firstSeenAt: timestamp("first_seen_at", { withTimezone: true }).notNull().defaultNow(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
    /** A model's draft, kept apart from the person's verdict below. */
    suggestion: jsonb("suggestion").$type<{
      verdict: ClaimVerdict;
      explanation: string;
      clauses: number[];
    }>(),
    verdict: text("verdict").$type<ClaimVerdict>(),
    explanation: text("explanation"),
    clauses: integer("clauses").array(),
    reviewedBy: uuid("reviewed_by").references(() => users.id),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  },
  (t) => [index("voter_claims_first_seen_idx").on(t.firstSeenAt)],
);
