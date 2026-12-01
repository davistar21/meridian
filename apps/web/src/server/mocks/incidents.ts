import "server-only";
import {
  type CaptureType,
  type ClassifierResult,
  type IncidentDetail,
  type IncidentReview,
  type IncidentSummary,
  type IncidentType,
  type LivenessResult,
  type ListIncidentsQuery,
  type ListIncidentsResponse,
  type LocationView,
  type ReportSummary,
  type ReviewIncidentRequest,
  type ReviewIncidentResponse,
  type Role,
  type Verdict,
} from "@meridian/core";
import { asc } from "drizzle-orm";
import type { Session } from "../auth/session";
import type { Db } from "../db/connect";
import { wards } from "../db/schema";
import { forbidden, notFound } from "../http/errors";
import { locationViewFor, mediaUrlFor } from "../incidents/access";
import { FALLBACK_LGAS, FALLBACK_WARDS, mockMediaUrl } from "./fixtures";

interface WardRef {
  id: string;
  lgaId: string;
  code: string;
  name: string;
  centroid: { lat: number; lng: number };
}

/** Fixture arrays are non-empty by construction; no non-null assertions in src. */
function pick<T>(items: readonly T[], index: number): T {
  const item = items[index % items.length];
  if (item === undefined) throw new Error("empty fixture list");
  return item;
}

async function loadWardRefs(db: Db): Promise<WardRef[]> {
  const rows = await db
    .select({
      id: wards.id,
      lgaId: wards.lgaId,
      code: wards.code,
      name: wards.name,
      centroid: wards.centroid,
    })
    .from(wards)
    .orderBy(asc(wards.code))
    .limit(8);

  if (rows.length === 0) {
    return FALLBACK_WARDS.map((w, i) => ({
      id: w.id,
      lgaId: pick(FALLBACK_LGAS, i).id,
      code: w.code,
      name: `Demo Ward ${i + 1}`,
      centroid: { lat: w.lat, lng: w.lng },
    }));
  }

  return rows.map((r) => ({
    id: r.id,
    lgaId: r.lgaId,
    code: r.code,
    name: r.name,
    centroid: { lat: r.centroid.y, lng: r.centroid.x },
  }));
}

interface Template {
  id: string;
  wardIndex: number;
  status: IncidentSummary["status"];
  type: IncidentType;
  typeConfirmed: boolean;
  witnessCount: number;
  reportCount: number;
  collusionFlag: boolean;
  firstReportAt: string;
  lastReportAt: string;
  duressIndex: number | null;
  reviews: IncidentReview[];
}

const REVIEWER_ID = "00000000-0000-4000-8000-000000000001";

/** Hand-written incidents spanning every status, type and privacy case. */
const TEMPLATES: Template[] = [
  {
    id: "00000000-0000-4000-8000-000000000001",
    wardIndex: 0,
    status: "confirmed",
    type: "prefilled_result_sheet",
    typeConfirmed: true,
    witnessCount: 3,
    reportCount: 3,
    collusionFlag: false,
    firstReportAt: "2026-11-29T10:15:00Z",
    lastReportAt: "2026-11-29T10:42:00Z",
    duressIndex: null,
    reviews: [
      {
        at: "2026-11-29T11:05:00Z",
        byUserId: REVIEWER_ID,
        action: "confirm",
        type: "prefilled_result_sheet",
        comment: "Three independent pseudonyms, same polling unit.",
      },
    ],
  },
  {
    id: "00000000-0000-4000-8000-000000000002",
    wardIndex: 1,
    status: "open",
    type: "bvas_failure",
    typeConfirmed: false,
    witnessCount: 2,
    reportCount: 2,
    collusionFlag: true,
    firstReportAt: "2026-11-29T09:12:00Z",
    lastReportAt: "2026-11-29T09:30:00Z",
    duressIndex: null,
    reviews: [],
  },
  {
    id: "00000000-0000-4000-8000-000000000003",
    wardIndex: 2,
    status: "escalated",
    type: "violence_intimidation",
    typeConfirmed: true,
    witnessCount: 1,
    reportCount: 1,
    collusionFlag: false,
    firstReportAt: "2026-11-28T16:05:00Z",
    lastReportAt: "2026-11-28T16:05:00Z",
    duressIndex: 0,
    reviews: [
      {
        at: "2026-11-28T16:20:00Z",
        byUserId: REVIEWER_ID,
        action: "escalate",
        type: "violence_intimidation",
        comment: "Duress flag raised; notify the state coordinator.",
      },
    ],
  },
  {
    id: "00000000-0000-4000-8000-000000000004",
    wardIndex: 3,
    status: "open",
    type: "vote_buying",
    typeConfirmed: false,
    witnessCount: 4,
    reportCount: 4,
    collusionFlag: false,
    firstReportAt: "2026-11-28T13:55:00Z",
    lastReportAt: "2026-11-28T14:20:00Z",
    duressIndex: null,
    reviews: [],
  },
  {
    id: "00000000-0000-4000-8000-000000000005",
    wardIndex: 4,
    status: "dismissed",
    type: "late_opening",
    typeConfirmed: true,
    witnessCount: 1,
    reportCount: 1,
    collusionFlag: false,
    firstReportAt: "2026-11-27T11:00:00Z",
    lastReportAt: "2026-11-27T11:00:00Z",
    duressIndex: null,
    reviews: [
      {
        at: "2026-11-27T12:30:00Z",
        byUserId: REVIEWER_ID,
        action: "dismiss",
        type: "late_opening",
        comment: "Opening was delayed but polls ran normally afterwards.",
      },
    ],
  },
  {
    id: "00000000-0000-4000-8000-000000000006",
    wardIndex: 5,
    status: "confirmed",
    type: "ballot_snatching",
    typeConfirmed: true,
    witnessCount: 2,
    reportCount: 2,
    collusionFlag: false,
    firstReportAt: "2026-11-27T09:10:00Z",
    lastReportAt: "2026-11-27T09:26:00Z",
    duressIndex: null,
    reviews: [],
  },
];

const addedReviews = new Map<string, IncidentReview[]>();

/** Review actions change the incident itself, not just its review list. */
type IncidentPatch = Partial<Pick<IncidentSummary, "status" | "type" | "typeConfirmed">>;
const incidentPatches = new Map<string, IncidentPatch>();

function patched(incident: IncidentSummary): IncidentSummary {
  const patch = incidentPatches.get(incident.id);
  return patch ? { ...incident, ...patch } : incident;
}

const round = (n: number) => Math.round(n * 10_000) / 10_000;

function locationFor(ward: WardRef, role: Role, seed: number): LocationView {
  return locationViewFor(role, {
    wardId: ward.id,
    centroid: ward.centroid,
    point: {
      lat: round(ward.centroid.lat + 0.0004 + (seed % 5) * 0.00011),
      lng: round(ward.centroid.lng - 0.0003 - (seed % 4) * 0.00009),
    },
    accuracyM: 6 + (seed % 7),
  });
}

function livenessFor(incidentIndex: number, reportIndex: number): LivenessResult {
  const flagged = incidentIndex === 1 && reportIndex === 1;
  const inconclusive = incidentIndex === 3 && reportIndex === 3;
  const verdict: Verdict = flagged ? "flag" : inconclusive ? "inconclusive" : "pass";
  return {
    verdict,
    signals: [
      {
        name: "motion_consistency",
        verdict: flagged ? "flag" : "pass",
        score: flagged ? 0.21 : 0.93,
        detail: flagged
          ? "Optical flow does not match the gyroscope trace"
          : "Optical flow matches the hand-held gyroscope trace",
      },
      {
        name: "screen_artefacts",
        verdict: flagged ? "flag" : "pass",
        score: flagged ? 0.17 : 0.95,
        detail: flagged
          ? "Periodic FFT peaks consistent with a screen refresh"
          : "No screen pattern found",
      },
      {
        name: "context",
        verdict: inconclusive ? "inconclusive" : "pass",
        score: inconclusive ? null : 0.9,
        detail: inconclusive
          ? "GPS accuracy too low to place the capture inside the ward"
          : "Location and timestamps fit the ward and election window",
      },
    ],
  };
}

function classifierFor(type: IncidentType, incidentIndex: number): ClassifierResult {
  return {
    provider: "mock",
    type,
    confidence: round(0.62 + (incidentIndex % 4) * 0.08),
    reason: "Mock classifier: matches the observer's selected type.",
  };
}

function buildReports(t: Template, ward: WardRef, role: Role): ReportSummary[] {
  const index = TEMPLATES.indexOf(t);
  const start = Date.parse(t.firstReportAt);
  return Array.from({ length: t.reportCount }, (_, i): ReportSummary => {
    const reportId = `00000000-0000-4000-8000-${String(1000 + index * 10 + i).padStart(12, "0")}`;
    return {
      id: reportId,
      status: "analysed",
      captureType: (i % 2 === 0 ? "photo" : "video") as CaptureType,
      capturedAt: new Date(start + i * 4 * 60 * 1000).toISOString(),
      location: locationFor(ward, role, index * 7 + i),
      observerType: t.type,
      liveness: livenessFor(index, i),
      classifier: classifierFor(t.type, index),
      duress: t.duressIndex === i,
      mediaUrl: mediaUrlFor(role, mockMediaUrl(reportId)),
    };
  });
}

function buildSummary(t: Template, ward: WardRef, role: Role): IncidentSummary {
  return patched({
    id: t.id,
    status: t.status,
    type: t.type,
    typeConfirmed: t.typeConfirmed,
    wardId: ward.id,
    location: locationFor(ward, role, TEMPLATES.indexOf(t)),
    witnessCount: t.witnessCount,
    multiWitness: t.witnessCount >= 3,
    collusionFlag: t.collusionFlag,
    reportCount: t.reportCount,
    firstReportAt: t.firstReportAt,
    lastReportAt: t.lastReportAt,
  });
}

function buildDetail(t: Template, ward: WardRef, role: Role): IncidentDetail {
  return {
    ...buildSummary(t, ward, role),
    reports: buildReports(t, ward, role),
    reviews: [...t.reviews, ...(addedReviews.get(t.id) ?? [])],
  };
}

/**
 * GET /api/incidents — fixture incidents, filtered and cursor-paginated, with
 * location precision applied to the caller's role (the privacy rule from F3).
 */
export async function listMockIncidents(
  db: Db,
  query: ListIncidentsQuery,
  role: Role,
): Promise<ListIncidentsResponse> {
  const wardRefs = await loadWardRefs(db);
  const all = TEMPLATES.map((t, i) => {
    const ward = pick(wardRefs, i);
    return { t, ward, summary: buildSummary(t, ward, role) };
  })
    .filter(({ summary }) => !query.status || summary.status === query.status)
    .filter(({ summary }) => !query.type || summary.type === query.type)
    .filter(({ ward }) => !query.wardId || ward.id === query.wardId)
    .filter(({ ward }) => !query.lgaId || ward.lgaId === query.lgaId)
    .filter(({ t }) => !query.since || Date.parse(t.lastReportAt) >= Date.parse(query.since))
    .sort((a, b) => Date.parse(b.t.lastReportAt) - Date.parse(a.t.lastReportAt))
    .map(({ summary }) => summary);

  const start = query.cursor ? Number.parseInt(query.cursor, 10) : 0;
  if (!Number.isFinite(start) || start < 0) {
    return { items: [], nextCursor: null };
  }
  const end = start + query.limit;
  return {
    items: all.slice(start, end),
    nextCursor: end < all.length ? String(end) : null,
  };
}

/** GET /api/incidents/:id */
export async function getMockIncident(db: Db, id: string, role: Role): Promise<IncidentDetail> {
  const index = TEMPLATES.findIndex((t) => t.id === id);
  const template = TEMPLATES[index];
  if (!template) throw notFound("Incident");

  const wardRefs = await loadWardRefs(db);
  const ward = pick(wardRefs, index);
  return buildDetail(template, ward, role);
}

/** POST /api/incidents/:id/reviews — appends in memory so the demo reflects the action. */
export async function reviewMockIncident(
  db: Db,
  id: string,
  input: ReviewIncidentRequest,
  session: Session,
): Promise<ReviewIncidentResponse> {
  if (!["vetted_analyst", "legal"].includes(session.role)) throw forbidden();

  const detail = await getMockIncident(db, id, session.role);
  const review: IncidentReview = {
    at: new Date().toISOString(),
    byUserId: session.userId,
    action: input.action,
    type: input.type ?? (input.action === "confirm" ? detail.type : null),
    comment: input.comment ?? null,
  };
  addedReviews.set(id, [...(addedReviews.get(id) ?? []), review]);

  const patch: IncidentPatch = {};
  if (input.action === "confirm") {
    patch.status = "confirmed";
    patch.typeConfirmed = true;
  } else if (input.action === "correct" && input.type) {
    patch.status = "confirmed";
    patch.type = input.type;
    patch.typeConfirmed = true;
  } else if (input.action === "escalate") {
    patch.status = "escalated";
  } else if (input.action === "dismiss") {
    patch.status = "dismissed";
  }
  incidentPatches.set(id, { ...incidentPatches.get(id), ...patch });

  return { review, incident: await getMockIncident(db, id, session.role) };
}
