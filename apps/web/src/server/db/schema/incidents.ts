import type {
  CaptureType,
  ClassifierResult,
  IncidentStatus,
  IncidentType,
  LivenessResult,
  ReportStatus,
  ReviewAction,
  ReviewOutcome,
} from "@meridian/core";
import {
  boolean,
  date,
  geometry,
  index,
  jsonb,
  pgEnum,
  pgTable,
  real,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { pollingUnits, wards } from "./geo";
import { users } from "./users";

const point = (name: string) => geometry(name, { type: "point", mode: "xy", srid: 4326 });

/** Literal tuples keep Drizzle's inferred row types as unions, not `string`. */
const INCIDENT_STATUSES = [
  "open",
  "confirmed",
  "escalated",
  "dismissed",
] as const satisfies readonly IncidentStatus[];
const INCIDENT_TYPES = [
  "late_opening",
  "bvas_failure",
  "over_voting",
  "ballot_snatching",
  "violence_intimidation",
  "vote_buying",
  "prefilled_result_sheet",
  "collation_disruption",
  "declaration_under_duress",
  "other",
] as const satisfies readonly IncidentType[];
const REVIEW_ACTIONS = [
  "confirm",
  "correct",
  "escalate",
  "dismiss",
] as const satisfies readonly ReviewAction[];

const REVIEW_OUTCOMES = [
  "escalate",
  "publish",
  "legal",
  "record",
  "dismiss",
] as const satisfies readonly ReviewOutcome[];

export const reviewOutcomeEnum = pgEnum("review_outcome", REVIEW_OUTCOMES);
export const incidentStatusEnum = pgEnum("incident_status", INCIDENT_STATUSES);
export const incidentTypeEnum = pgEnum("incident_type", INCIDENT_TYPES);
export const reviewActionEnum = pgEnum("review_action", REVIEW_ACTIONS);

/**
 * One clustered event. A report creates an incident or joins an active one
 * (see server/incidents/cluster.ts). `point` is the first known report point;
 * precision is applied per caller when the incident is read.
 */
export const incidents = pgTable(
  "incidents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    status: incidentStatusEnum("status").notNull().default("open"),
    type: incidentTypeEnum("type").notNull(),
    typeConfirmed: boolean("type_confirmed").notNull().default(false),
    wardId: uuid("ward_id")
      .notNull()
      .references(() => wards.id),
    /**
     * PRD v0.4: one place, one type, one day. Null for incidents clustered
     * before v0.4 (reports without a place).
     */
    placeId: uuid("place_id").references(() => pollingUnits.id),
    /** Nigeria-time calendar day of the first report; part of the v0.4 key. */
    day: date("day"),
    point: point("point"),
    accuracyM: real("accuracy_m"),
    firstReportAt: timestamp("first_report_at", { withTimezone: true }).notNull(),
    lastReportAt: timestamp("last_report_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("incidents_status_last_report_idx").on(t.status, t.lastReportAt),
    index("incidents_ward_id_idx").on(t.wardId),
    index("incidents_point_gix").using("gist", t.point),
    index("incidents_place_type_day_idx").on(t.placeId, t.type, t.day),
  ],
);

/**
 * Incidents-owned read model for incident membership and display. Noah's
 * reports table remains the evidence source of truth; `assignReportToIncident`
 * is the only writer. Keeping the projection here lets dashboard reads work
 * without reaching into the trust/ingest schema.
 */
export const incidentReports = pgTable(
  "incident_reports",
  {
    reportId: uuid("report_id").primaryKey(),
    incidentId: uuid("incident_id")
      .notNull()
      .references(() => incidents.id, { onDelete: "cascade" }),
    pseudonymHash: text("pseudonym_hash").notNull(),
    deviceThumbprint: text("device_thumbprint").notNull(),
    capturedAt: timestamp("captured_at", { withTimezone: true }).notNull(),
    wardId: uuid("ward_id")
      .notNull()
      .references(() => wards.id),
    placeId: uuid("place_id"),
    point: point("point"),
    accuracyM: real("accuracy_m"),
    status: text("status").$type<ReportStatus>().notNull(),
    captureType: text("capture_type").$type<CaptureType>().notNull(),
    observerType: text("observer_type").$type<IncidentType>(),
    classifier: jsonb("classifier").$type<ClassifierResult>(),
    liveness: jsonb("liveness").$type<LivenessResult>(),
    duress: boolean("duress").notNull().default(false),
    mediaBlobKey: text("media_blob_key"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("incident_reports_incident_id_idx").on(t.incidentId),
    index("incident_reports_pseudonym_idx").on(t.incidentId, t.pseudonymHash),
    index("incident_reports_device_idx").on(t.incidentId, t.deviceThumbprint),
  ],
);

/** Analyst and legal review actions. Reviews are append-only. */
export const reviews = pgTable(
  "reviews",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    incidentId: uuid("incident_id")
      .notNull()
      .references(() => incidents.id, { onDelete: "cascade" }),
    byUserId: uuid("by_user_id")
      .notNull()
      .references(() => users.id),
    action: reviewActionEnum("action").notNull(),
    type: incidentTypeEnum("type"),
    comment: text("comment"),
    // PRD v0.4 review. Null on reviews saved through the old confirm/correct API.
    credible: boolean("credible"),
    correctedType: incidentTypeEnum("corrected_type"),
    outcome: reviewOutcomeEnum("outcome"),
    escalatedTo: text("escalated_to"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("reviews_incident_id_idx").on(t.incidentId)],
);
