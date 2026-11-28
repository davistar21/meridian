import { Role } from "@meridian/core";
import { pgEnum, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

export const roleEnum = pgEnum("role", Role.options as [string, ...string[]]);

/**
 * CSO staff only (analysts, officers, legal, admins).
 * Observers are NEVER rows here: they exist only as escrowed ciphertext and pseudonyms.
 */
export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  displayName: text("display_name").notNull(),
  role: roleEnum("role").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  disabledAt: timestamp("disabled_at", { withTimezone: true }),
});
