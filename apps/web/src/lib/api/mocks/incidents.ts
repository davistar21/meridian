import type {
  IncidentBrief,
  IncidentDetail,
  IncidentType,
  ListIncidentsQuery,
  ReportSummary,
  ReviewDecision,
  SubmitReviewRequest,
} from "@meridian/core";
import { ApiRequestError } from "../client";

/**
 * Synthetic incidents in the PRD v0.4 shape (place, latestReview, typeHint),
 * for tests and for building the review screen before the backend serves
 * v0.4. Places and numbers are made up. Reviews are kept in memory for the
 * page's lifetime only.
 */

const WARD = "00000000-0000-4000-8000-0000000000a3";
const ANALYST = "00000000-0000-4000-8000-00000000a002";
const at = (hoursAgo: number) => new Date(Date.now() - hoursAgo * 3_600_000).toISOString();
const id = (n: number) => `00000000-0000-4000-8000-0000000c${String(n).padStart(4, "0")}`;

type Detail = IncidentDetail;

function report(
  n: number,
  hoursAgo: number,
  observerType: IncidentType,
  extra: Partial<ReportSummary> = {},
): ReportSummary {
  return {
    id: id(500 + n),
    status: "analysed",
    captureType: "photo",
    capturedAt: at(hoursAgo),
    location: {
      precision: "exact",
      wardId: WARD,
      point: { lat: 6.5 + n / 1000, lng: 3.35 + n / 1000 },
      accuracyM: 12,
    },
    observerType,
    liveness: {
      verdict: "pass",
      signals: [
        {
          name: "motion_consistency",
          verdict: "pass",
          score: 0.91,
          detail: "Hand movement matches the sensors",
        },
        {
          name: "screen_artefacts",
          verdict: "pass",
          score: 0.08,
          detail: "No screen pattern found",
        },
        { name: "context", verdict: "pass", score: null, detail: "Taken inside the declared ward" },
        { name: "known_media", verdict: "pass", score: null, detail: "Not seen before" },
      ],
    },
    classifier: null,
    typeHint: null,
    distanceFromPlaceM: 40,
    duress: false,
    mediaUrl: null,
    ...extra,
  };
}

function incident(
  n: number,
  type: IncidentType,
  placeName: string,
  reports: [ReportSummary, ...ReportSummary[]],
  extra: Partial<Detail> = {},
): Detail {
  const [first] = reports;
  const times = reports.map((r) => r.capturedAt);
  const earliest = times.reduce((a, b) => (a < b ? a : b));
  const latest = times.reduce((a, b) => (a > b ? a : b));
  return {
    id: id(n),
    status: "open",
    type,
    typeConfirmed: false,
    place: {
      id: id(900 + n),
      kind: placeName.includes("collation") ? "ward_collation" : "polling_unit",
      code: `24-07-03-${String(n).padStart(3, "0")}`,
      name: placeName,
      wardId: WARD,
    },
    latestReview: null,
    reportsSinceReview: 0,
    wardId: WARD,
    location: first.location ?? {
      precision: "ward",
      wardId: WARD,
      centroid: { lat: 6.5, lng: 3.35 },
    },
    witnessCount: reports.length,
    multiWitness: reports.length >= 3,
    collusionFlag: false,
    duress: reports.some((r) => r.duress),
    reportCount: reports.length,
    firstReportAt: earliest,
    lastReportAt: latest,
    reports,
    reviews: [],
    decisions: [],
    ...extra,
  };
}

function seed(): Detail[] {
  return [
    incident(1, "violence_intimidation", "Demo PU 004, Community Primary School", [
      report(1, 0.4, "violence_intimidation", { duress: true }),
    ]),
    incident(2, "vote_buying", "Demo PU 012, Town Hall", [
      report(2, 2.1, "vote_buying"),
      report(3, 1.9, "vote_buying"),
      report(4, 1.6, "vote_buying"),
      report(5, 1.2, "vote_buying"),
    ]),
    incident(
      3,
      "bvas_failure",
      "Demo PU 019, Market Square",
      [
        report(6, 3.0, "bvas_failure", {
          typeHint: {
            provider: "mock",
            suggestedType: "late_opening",
            confidence: 0.62,
            reason: "Queue visible and the BVAS case is closed; could be a late start.",
          },
        }),
        report(7, 2.8, "bvas_failure", { distanceFromPlaceM: 3100 }),
      ],
      { collusionFlag: true },
    ),
    incident(4, "collation_disruption", "Demo ward collation centre", [
      report(8, 5.0, "collation_disruption", {
        liveness: {
          verdict: "flag",
          signals: [
            {
              name: "motion_consistency",
              verdict: "inconclusive",
              score: 0.5,
              detail: "Too little movement to tell",
            },
            {
              name: "screen_artefacts",
              verdict: "flag",
              score: 0.81,
              detail: "Looks like a photo of a screen",
            },
            {
              name: "context",
              verdict: "pass",
              score: null,
              detail: "Taken inside the declared ward",
            },
            { name: "known_media", verdict: "pass", score: null, detail: "Not seen before" },
          ],
        },
      }),
    ]),
    incident(5, "late_opening", "Demo PU 027, Health Centre", [report(9, 7.5, "late_opening")], {
      latestReview: {
        at: at(6),
        byUserId: ANALYST,
        credible: true,
        correctedType: null,
        outcome: "record",
        escalatedTo: null,
        comment: null,
      },
      decisions: [
        {
          at: at(6),
          byUserId: ANALYST,
          credible: true,
          correctedType: null,
          outcome: "record",
          escalatedTo: null,
          comment: null,
        },
      ],
    }),
  ];
}

let store: Detail[] | null = null;
const db = () => (store ??= seed());

/** For tests: start again from the seed. */
export function resetIncidentMocks() {
  store = null;
}

const needsReview = (i: Detail) => !i.latestReview || (i.reportsSinceReview ?? 0) > 0;

function toSummary(i: Detail) {
  const { reports: _r, reviews: _v, decisions: _d, ...summary } = i;
  return summary;
}

export function listIncidents(query: Partial<ListIncidentsQuery> = {}) {
  const items = db()
    .filter((i) => !query.type || i.type === query.type)
    .filter((i) => {
      if (!query.review) return true;
      if (query.review === "needs_review") return needsReview(i);
      return i.latestReview?.outcome === query.review;
    })
    // PRD v0.4 order: duress first, then more witnesses, then oldest.
    .sort(
      (a, b) =>
        Number(b.duress) - Number(a.duress) ||
        b.witnessCount - a.witnessCount ||
        a.firstReportAt.localeCompare(b.firstReportAt),
    )
    .map(toSummary);
  return { items, nextCursor: null };
}

function find(incidentId: string): Detail {
  const found = db().find((i) => i.id === incidentId);
  if (!found) {
    throw new ApiRequestError("api", "Incident not found", { code: "not_found", status: 404 });
  }
  return found;
}

export function getIncident(incidentId: string) {
  return find(incidentId);
}

export function submitReview(incidentId: string, body: SubmitReviewRequest) {
  const i = find(incidentId);
  if (body.correctedType !== undefined && body.correctedType === i.type) {
    throw new ApiRequestError("api", "The corrected type is the same as the current one", {
      code: "bad_request",
      status: 400,
    });
  }
  const decision: ReviewDecision = {
    at: new Date().toISOString(),
    byUserId: ANALYST,
    credible: body.credible,
    correctedType: body.correctedType ?? null,
    outcome: body.outcome,
    escalatedTo: body.escalatedTo ?? null,
    comment: body.comment ?? null,
  };
  i.type = body.correctedType ?? i.type;
  i.latestReview = decision;
  i.reportsSinceReview = 0;
  i.decisions = [...(i.decisions ?? []), decision];
  return { decision, incident: i };
}

/** A fixed brief for screens and tests; the real one comes from the assistant. */
export function briefFor(incidentId: string): IncidentBrief {
  const i = find(incidentId);
  return {
    incidentId,
    provider: "mock",
    model: "none",
    generatedAt: new Date().toISOString(),
    summary: `Practice brief (no AI model configured). ${i.reportCount} report${i.reportCount === 1 ? "" : "s"} from ${i.witnessCount} witness${i.witnessCount === 1 ? "" : "es"}.`,
    typeAssessment: {
      fitsType: true,
      suggestedType: null,
      why: "Not assessed: no model configured.",
    },
    points: [
      {
        text: `${i.witnessCount} witness${i.witnessCount === 1 ? "" : "es"} reported this.`,
        basis: "reports",
      },
    ],
    openQuestions: [],
    steps: [
      {
        tool: "get_incident",
        asked: "the incident and its reports",
        found: `${i.reportCount} reports`,
      },
    ],
  };
}
