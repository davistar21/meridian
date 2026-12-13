import { Custodian } from "@meridian/core";
import { sql } from "drizzle-orm";
import {
  date,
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
import { users } from "./users";

export const custodianEnum = pgEnum("custodian", Custodian.options as [string, ...string[]]);

/**
 * Public halves of the escrow custodians' keys. At most one current key per
 * custodian; registering a new one retires the old (old escrow records still
 * name the key they were sealed to).
 */
export const custodianKeys = pgTable(
  "custodian_keys",
  {
    id: text("id").primaryKey(),
    custodian: custodianEnum("custodian").notNull(),
    publicKeySpki: text("public_key_spki").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    retiredAt: timestamp("retired_at", { withTimezone: true }),
  },
  (t) => [
    uniqueIndex("custodian_keys_current_unique")
      .on(t.custodian)
      .where(sql`${t.retiredAt} IS NULL`),
  ],
);

/**
 * Sealed observer identities. Ciphertext only: the server can't open these,
 * and nothing here links to the observer's pseudonyms.
 */
export const escrowRecords = pgTable("escrow_records", {
  id: uuid("id").primaryKey().defaultRandom(),
  schemeVersion: integer("scheme_version").notNull(),
  ciphertext: text("ciphertext").notNull(),
  iv: text("iv").notNull(),
  /** [{ custodian, custodianKeyId, encryptedShare }] x3 */
  shares: jsonb("shares").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** One pseudonym-signing RSA key per ward per election date. Private half sealed by the key vault. */
export const issuerKeys = pgTable(
  "issuer_keys",
  {
    id: text("id").primaryKey(),
    wardId: uuid("ward_id")
      .notNull()
      .references(() => wards.id),
    electionDate: date("election_date", { mode: "string" }).notNull(),
    publicKeySpki: text("public_key_spki").notNull(),
    privateKeyCiphertext: text("private_key_ciphertext").notNull(),
    privateKeyIv: text("private_key_iv").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("issuer_keys_ward_date_unique").on(t.wardId, t.electionDate)],
);

/**
 * Single-use enrolment codes. Only a SHA-256 of the code is stored.
 * Unique on (escrow, ward, date): one observer gets at most one pseudonym
 * per ward per day (ADR-002). An unredeemed code can be reissued in place;
 * once redeemed, the row blocks any further code.
 */
export const enrolmentCodes = pgTable(
  "enrolment_codes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    codeHash: text("code_hash").notNull(),
    escrowId: uuid("escrow_id")
      .notNull()
      .references(() => escrowRecords.id),
    wardId: uuid("ward_id")
      .notNull()
      .references(() => wards.id),
    electionDate: date("election_date", { mode: "string" }).notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    redeemedAt: timestamp("redeemed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("enrolment_codes_code_hash_unique").on(t.codeHash),
    uniqueIndex("enrolment_codes_escrow_ward_date_unique").on(t.escrowId, t.wardId, t.electionDate),
  ],
);

/**
 * Group enrolment sessions (ADR-004). The secret drives the code on the
 * officer's screen, which changes every minute. No names here.
 */
export const enrolmentSessions = pgTable(
  "enrolment_sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Short handle observers type with the code if the camera fails. */
    handle: text("handle").notNull(),
    secret: text("secret").notNull(),
    wardId: uuid("ward_id")
      .notNull()
      .references(() => wards.id),
    electionDate: date("election_date", { mode: "string" }).notNull(),
    cap: integer("cap").notNull(),
    opensAt: timestamp("opens_at", { withTimezone: true }).notNull(),
    closesAt: timestamp("closes_at", { withTimezone: true }).notNull(),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("enrolment_sessions_handle_unique").on(t.handle)],
);

/**
 * One observer asking to join a session: their sealed identity (an escrow
 * record), the match number shown on their phone, and a hash of the token
 * that lets only that phone collect the code once approved.
 */
export const enrolmentRequests = pgTable(
  "enrolment_requests",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sessionId: uuid("session_id")
      .notNull()
      .references(() => enrolmentSessions.id),
    escrowId: uuid("escrow_id")
      .notNull()
      .references(() => escrowRecords.id),
    matchCode: text("match_code").notNull(),
    tokenHash: text("token_hash").notNull(),
    status: text("status").$type<"pending" | "approved" | "rejected" | "delivered">().notNull(),
    decidedBy: uuid("decided_by").references(() => users.id),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("enrolment_requests_session_match_unique").on(t.sessionId, t.matchCode)],
);
