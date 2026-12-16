import { createHash } from "node:crypto";
import type {
  ClassifierResult,
  IncidentStatus,
  IncidentType,
  LivenessResult,
  ReviewAction,
  ReviewOutcome,
  Verdict,
} from "@meridian/core";
import { asc, eq, like } from "drizzle-orm";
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
  /** Where the reviewer sent it; "legal" makes it visible to legal officers. */
  outcome?: ReviewOutcome;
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
      outcome: "legal",
      at: "2026-11-29T11:05:00Z",
      comment: "Three independent pseudonyms, same polling unit. Sending to legal for a pack.",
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
      actor: "vetted_analyst",
      action: "escalate",
      outcome: "legal",
      at: "2026-11-28T16:20:00Z",
      comment: "Duress flag raised; legal to advise before the state coordinator is told.",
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

interface PlaceRow {
  id: string;
  location: { x: number; y: number };
}

/** About 11 m of latitude; longitude is close enough this near the equator. */
const DEGREES_PER_11M = 0.0001;

/**
 * Where a seeded report was captured: 10-45 m from its polling unit, like a
 * real phone fix. One report (incident 4, report 4, the low-accuracy one) is
 * ~600 m off so the distance check has something to catch.
 */
function capturePoint(place: PlaceRow, incidentIndex: number, reportIndex: number) {
  if (incidentIndex === 3 && reportIndex === 3) {
    return { x: round(place.location.x + 0.0042), y: round(place.location.y - 0.0035) };
  }
  const step = 1 + (reportIndex % 4);
  const angle = (incidentIndex * 1.3 + reportIndex * 2.1) % (2 * Math.PI);
  return {
    x: round6(place.location.x + Math.cos(angle) * step * DEGREES_PER_11M),
    y: round6(place.location.y + Math.sin(angle) * step * DEGREES_PER_11M),
  };
}

const round6 = (n: number) => Math.round(n * 1_000_000) / 1_000_000;

/** Synthetic sample media in scripts/demo-media, uploaded by `pnpm db:seed`. */
export function demoMediaKey(
  fixtureId: string,
  reportIndex: number,
  captureType: "photo" | "video",
) {
  return `demo/incidents/${fixtureId}/report-${reportIndex}.${captureType === "photo" ? "jpg" : "webm"}`;
}

/** Which sample file each seeded report's media key holds. */
export function demoMediaFiles(): { key: string; file: string; contentType: string }[] {
  return FIXTURES.flatMap((fixture) =>
    Array.from({ length: fixture.reportCount }, (_, reportIndex) => {
      const captureType = reportIndex % 2 === 0 ? "photo" : "video";
      return {
        key: demoMediaKey(fixture.id, reportIndex, captureType),
        file: `${fixture.type}.${captureType === "photo" ? "jpg" : "webm"}`,
        contentType: captureType === "photo" ? "image/jpeg" : "video/webm",
      };
    }),
  );
}

function reportRowsFor(
  fixture: Fixture,
  ward: WardRow,
  place: PlaceRow,
  incidentIndex: number,
): (typeof incidentReports.$inferInsert)[] {
  const start = Date.parse(fixture.startedAt);
  return Array.from({ length: fixture.reportCount }, (_, reportIndex) => {
    const capturedAt = new Date(start + reportIndex * reportIntervalMs);
    const point = capturePoint(place, incidentIndex, reportIndex);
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
      placeId: place.id,
      point,
      accuracyM: 6 + (reportIndex % 7),
      status: "analysed",
      captureType,
      observerType: fixture.type,
      classifier: classifierFor(fixture.type, incidentIndex),
      liveness: livenessFor(verdict),
      duress: fixture.duressIndex === reportIndex,
      mediaBlobKey: demoMediaKey(fixture.id, reportIndex, captureType),
      // Arrived a minute after capture, so seeded reviews come after their reports.
      createdAt: new Date(capturedAt.getTime() + 60_000),
    } satisfies typeof incidentReports.$inferInsert;
  });
}

/**
 * Seed the six hand-written incidents used by the dashboard and integration
 * tests. Idempotent by fixed IDs; call resetIncidentFixtures() to restore state.
 * `reviewers` says who wrote the sample reviews; by default, the seeded staff.
 */
export async function seedIncidentFixtures(
  db: Db,
  reviewers?: { analystId: string; legalId: string },
): Promise<void> {
  const wardRows = await db
    .select({ id: wards.id, centroid: wards.centroid })
    .from(wards)
    // Only the made-up state: never place a made-up incident in a real ward.
    .where(like(wards.code, "38-%"))
    .orderBy(asc(wards.code))
    .limit(FIXTURES.length);
  if (wardRows.length < FIXTURES.length) {
    throw new Error("seed geography before incidents");
  }

  const firstWithRole = async (role: "vetted_analyst" | "legal") => {
    const [user] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.role, role))
      .limit(1);
    if (!user) throw new Error("seed staff before incidents");
    return user.id;
  };
  const analystId = reviewers?.analystId ?? (await firstWithRole("vetted_analyst"));
  const legalId = reviewers?.legalId ?? (await firstWithRole("legal"));

  for (const [incidentIndex, fixture] of FIXTURES.entries()) {
    const ward = wardRows[incidentIndex];
    if (!ward) throw new Error("missing fixture ward");
    // Each fixture happens at a different kind of polling unit in its ward
    // (a school, a town hall, a market...), so the places read like real ones.
    const [place] = await db
      .select({ id: pollingUnits.id, location: pollingUnits.location })
      .from(pollingUnits)
      .where(eq(pollingUnits.wardId, ward.id))
      .orderBy(asc(pollingUnits.code))
      .offset((incidentIndex * 3) % 10)
      .limit(1);
    if (!place) throw new Error("seed polling units before incidents");
    const reports = reportRowsFor(fixture, ward, place, incidentIndex);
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
        placeId: place.id,
        day: nigeriaDay(first.capturedAt),
        point: first.point ?? null,
        accuracyM: first.accuracyM ?? null,
        firstReportAt: first.capturedAt,
        lastReportAt: last.capturedAt,
        createdAt: first.capturedAt,
        updatedAt: last.capturedAt,
      })
      .onConflictDoNothing();

    await db.insert(incidentReports).values(reports).onConflictDoNothing();

    // Databases seeded before these values settled catch up here. Only the
    // fixed fixture rows are touched, never real reports.
    await db
      .update(incidents)
      .set({ placeId: place.id, day: nigeriaDay(first.capturedAt), point: first.point ?? null })
      .where(eq(incidents.id, fixture.id));
    for (const report of reports) {
      await db
        .update(incidentReports)
        .set({ placeId: place.id, point: report.point, mediaBlobKey: report.mediaBlobKey })
        .where(eq(incidentReports.reportId, report.reportId));
    }

    if (fixture.review) {
      await db
        .insert(reviews)
        .values({
          id: `00000000-0000-4000-8000-${String(1001 + incidentIndex).padStart(12, "0")}`,
          incidentId: fixture.id,
          byUserId: fixture.review.actor === "legal" ? legalId : analystId,
          action: fixture.review.action,
          type: fixture.type,
          comment: fixture.review.comment,
          ...(fixture.review.outcome
            ? { outcome: fixture.review.outcome, credible: fixture.review.action !== "dismiss" }
            : {}),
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
