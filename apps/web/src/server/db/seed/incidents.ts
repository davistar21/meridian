import { createHash } from "node:crypto";
import type {
  ClassifierResult,
  IncidentStatus,
  IncidentType,
  LivenessResult,
  ReviewAction,
  Verdict,
} from "@meridian/core";
import { and, asc, eq, isNull } from "drizzle-orm";
import type { Db } from "../connect";
import {
  evidencePacks,
  incidentReports,
  incidents,
  pollingUnits,
  reviews,
  users,
  wards,
} from "../schema";
import { nigeriaDay } from "../../incidents/day";

interface FixtureReview {
  actor: "vetted_analyst" | "legal";
  action: ReviewAction;
  at: string;
  comment: string;
}

interface Fixture {
  id: string;
  status: IncidentStatus;
  type: IncidentType;
  typeConfirmed: boolean;
  reportCount: number;
  /** Index of the report that carries the duress flag, if any. */
  duressIndex: number | null;
  startedAt: string;
  review: FixtureReview | null;
}

/** Hand-written incidents spanning every status, type and privacy case. */
const FIXTURES: readonly Fixture[] = [
  {
    id: "00000000-0000-4000-8000-000000000001",
    status: "confirmed",
    type: "prefilled_result_sheet",
    typeConfirmed: true,
    reportCount: 3,
    duressIndex: null,
    startedAt: "2026-11-29T10:15:00Z",
    review: {
      actor: "vetted_analyst",
      action: "confirm",
      at: "2026-11-29T11:05:00Z",
      comment: "Three independent pseudonyms, same polling unit.",
    },
  },
  {
    id: "00000000-0000-4000-8000-000000000002",
    status: "open",
    type: "bvas_failure",
    typeConfirmed: false,
    reportCount: 2,
    duressIndex: null,
    startedAt: "2026-11-29T09:12:00Z",
    review: null,
  },
  {
    id: "00000000-0000-4000-8000-000000000003",
    status: "escalated",
    type: "violence_intimidation",
    typeConfirmed: true,
    reportCount: 1,
    duressIndex: 0,
    startedAt: "2026-11-28T16:05:00Z",
    review: {
      actor: "legal",
      action: "escalate",
      at: "2026-11-28T16:20:00Z",
      comment: "Duress flag raised; notify the state coordinator.",
    },
  },
  {
    id: "00000000-0000-4000-8000-000000000004",
    status: "open",
    type: "vote_buying",
    typeConfirmed: false,
    reportCount: 4,
    duressIndex: null,
    startedAt: "2026-11-28T13:55:00Z",
    review: null,
  },
  {
    id: "00000000-0000-4000-8000-000000000005",
    status: "dismissed",
    type: "late_opening",
    typeConfirmed: true,
    reportCount: 1,
    duressIndex: null,
    startedAt: "2026-11-27T11:00:00Z",
    review: {
      actor: "vetted_analyst",
      action: "dismiss",
      at: "2026-11-27T12:30:00Z",
      comment: "Opening was delayed but polls ran normally afterwards.",
    },
  },
  {
    id: "00000000-0000-4000-8000-000000000006",
    status: "confirmed",
    type: "ballot_snatching",
    typeConfirmed: true,
    reportCount: 2,
    duressIndex: null,
    startedAt: "2026-11-27T09:10:00Z",
    review: null,
  },
];

interface WardRow {
  id: string;
  centroid: { x: number; y: number };
}

const round = (n: number) => Math.round(n * 10_000) / 10_000;
const reportIntervalMs = 4 * 60 * 1000;

function classifierFor(type: IncidentType, incidentIndex: number): ClassifierResult {
  return {
    provider: "mock",
    type,
    confidence: round(0.62 + (incidentIndex % 4) * 0.08),
    reason: "Mock classifier: matches the observer's selected type.",
  };
}

function livenessFor(verdict: Verdict): LivenessResult {
  return {
    verdict,
    signals: [
      {
        name: "motion_consistency",
        verdict: verdict === "flag" ? "flag" : "pass",
        score: verdict === "flag" ? 0.21 : 0.93,
        detail:
          verdict === "flag"
            ? "Optical flow does not match the gyroscope trace"
            : "Optical flow matches the hand-held gyroscope trace",
      },
      {
        name: "screen_artefacts",
        verdict: verdict === "flag" ? "flag" : "pass",
        score: verdict === "flag" ? 0.17 : 0.95,
        detail:
          verdict === "flag"
            ? "Periodic FFT peaks consistent with a screen refresh"
            : "No screen pattern found",
      },
      {
        name: "context",
        verdict: verdict === "inconclusive" ? "inconclusive" : "pass",
        score: verdict === "inconclusive" ? null : 0.9,
        detail:
          verdict === "inconclusive"
            ? "GPS accuracy too low to place the capture inside the ward"
            : "Location and timestamps fit the ward and election window",
      },
    ],
  };
}

function reportRowsFor(
  fixture: Fixture,
  ward: WardRow,
  incidentIndex: number,
): (typeof incidentReports.$inferInsert)[] {
  const start = Date.parse(fixture.startedAt);
  return Array.from({ length: fixture.reportCount }, (_, reportIndex) => {
    const capturedAt = new Date(start + reportIndex * reportIntervalMs);
    const lat = round(ward.centroid.y + 0.0004 + (reportIndex % 5) * 0.00011);
    const lng = round(ward.centroid.x - 0.0003 - (reportIndex % 4) * 0.00009);
    const captureType = reportIndex % 2 === 0 ? "photo" : "video";
    const verdict: Verdict =
      incidentIndex === 1 && reportIndex === 1
        ? "flag"
        : incidentIndex === 3 && reportIndex === 3
          ? "inconclusive"
          : "pass";

    return {
      reportId: `00000000-0000-4000-8000-${String(1000 + incidentIndex * 10 + reportIndex).padStart(12, "0")}`,
      incidentId: fixture.id,
      pseudonymHash: createHash("sha256")
        .update(`demo:pseudonym:${incidentIndex}:${reportIndex}`)
        .digest("hex"),
      // Incident 2 deliberately reuses one device thumbprint under two pseudonyms.
      deviceThumbprint:
        incidentIndex === 1
          ? "demo-device-collusion"
          : `demo-device-${incidentIndex}-${reportIndex}`,
      capturedAt,
      wardId: ward.id,
      point: { x: lng, y: lat },
      accuracyM: 6 + (reportIndex % 7),
      status: "analysed",
      captureType,
      observerType: fixture.type,
      classifier: classifierFor(fixture.type, incidentIndex),
      liveness: livenessFor(verdict),
      duress: fixture.duressIndex === reportIndex,
      mediaBlobKey: `demo/incidents/${fixture.id}/report-${reportIndex}.${
        captureType === "photo" ? "jpg" : "mp4"
      }`,
    } satisfies typeof incidentReports.$inferInsert;
  });
}

/**
 * Seed the six hand-written incidents used by the dashboard and integration
 * tests. Idempotent by fixed IDs; call resetIncidentFixtures() to restore state.
 */
export async function seedIncidentFixtures(db: Db): Promise<void> {
  const wardRows = await db
    .select({ id: wards.id, centroid: wards.centroid })
    .from(wards)
    .orderBy(asc(wards.code))
    .limit(FIXTURES.length);
  if (wardRows.length < FIXTURES.length) {
    throw new Error("seed geography before incidents");
  }

  const [analyst] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.role, "vetted_analyst"))
    .limit(1);
  const [legal] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.role, "legal"))
    .limit(1);
  if (!analyst || !legal) throw new Error("seed staff before incidents");

  for (const [incidentIndex, fixture] of FIXTURES.entries()) {
    const ward = wardRows[incidentIndex];
    if (!ward) throw new Error("missing fixture ward");
    const reports = reportRowsFor(fixture, ward, incidentIndex);
    const first = reports[0];
    const last = reports[reports.length - 1];
    if (!first || !last) throw new Error("fixture incident has no reports");

    await db
      .insert(incidents)
      .values({
        id: fixture.id,
        status: fixture.status,
        type: fixture.type,
        typeConfirmed: fixture.typeConfirmed,
        wardId: ward.id,
        point: first.point ?? null,
        accuracyM: first.accuracyM ?? null,
        firstReportAt: first.capturedAt,
        lastReportAt: last.capturedAt,
        createdAt: first.capturedAt,
        updatedAt: last.capturedAt,
      })
      .onConflictDoNothing();

    await db.insert(incidentReports).values(reports).onConflictDoNothing();

    // v0.4: each fixture happens at a real polling unit in its ward. Set here
    // as well as on insert so databases seeded before v0.4 catch up.
    const [unit] = await db
      .select({ id: pollingUnits.id })
      .from(pollingUnits)
      .where(eq(pollingUnits.wardId, ward.id))
      .orderBy(asc(pollingUnits.code))
      .limit(1);
    if (unit) {
      await db
        .update(incidents)
        .set({ placeId: unit.id, day: nigeriaDay(first.capturedAt) })
        .where(and(eq(incidents.id, fixture.id), isNull(incidents.placeId)));
      await db
        .update(incidentReports)
        .set({ placeId: unit.id })
        .where(and(eq(incidentReports.incidentId, fixture.id), isNull(incidentReports.placeId)));
    }

    if (fixture.review) {
      await db
        .insert(reviews)
        .values({
          id: `00000000-0000-4000-8000-${String(1001 + incidentIndex).padStart(12, "0")}`,
          incidentId: fixture.id,
          byUserId: fixture.review.actor === "legal" ? legal.id : analyst.id,
          action: fixture.review.action,
          type: fixture.type,
          comment: fixture.review.comment,
          createdAt: new Date(fixture.review.at),
        })
        .onConflictDoNothing();
    }
  }
}

/** Delete and restore the seeded incidents. Integration tests use this per test. */
export async function resetIncidentFixtures(db: Db): Promise<void> {
  await db.delete(reviews);
  await db.delete(incidentReports);
  // Packs block incident deletion on purpose (evidence safety), so clear them first.
  await db.delete(evidencePacks);
  await db.delete(incidents);
  await seedIncidentFixtures(db);
}
