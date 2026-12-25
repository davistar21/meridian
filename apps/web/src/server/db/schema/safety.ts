import { index, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { wards } from "./geo";
import { users } from "./users";

/**
 * An observer opened the app with the safety PIN. One row per pseudonym,
 * holding only its hash and ward: no GPS, no IP address, no name.
 */
export const safetyAlerts = pgTable(
  "safety_alerts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    pseudonymHash: text("pseudonym_hash").notNull().unique(),
    wardId: uuid("ward_id")
      .notNull()
      .references(() => wards.id),
    /** When the PIN was last typed, by the phone's clock (never in the future). */
    openedAt: timestamp("opened_at", { withTimezone: true }).notNull(),
    handledBy: uuid("handled_by").references(() => users.id),
    /** Null while the alert is open. */
    handledAt: timestamp("handled_at", { withTimezone: true }),
  },
  (t) => [index("safety_alerts_handled_idx").on(t.handledAt)],
);
