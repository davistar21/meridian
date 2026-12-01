import { Role } from "@meridian/core";
import { pgEnum, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

export const roleEnum = pgEnum("role", Role.options as [string, ...string[]]);

/**
 * CSO staff only (analysts, officers, legal, admins).
 * Observers are NEVER rows here: they exist only as escrowed ciphertext and pseudonyms.
 *
 * Email is stored lowercase and is the sign-in identifier. Passwords are
 * argon2id; every staff account has a TOTP secret. The auth service is the
 * only writer of these credential columns.
 */
export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    email: text("email").notNull(),
    displayName: text("display_name").notNull(),
    role: roleEnum("role").notNull(),
    passwordHash: text("password_hash").notNull(),
    totpSecret: text("totp_secret").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    disabledAt: timestamp("disabled_at", { withTimezone: true }),
  },
  (t) => [uniqueIndex("users_email_unique").on(t.email)],
);
