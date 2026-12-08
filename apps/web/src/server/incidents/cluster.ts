import "server-only";
import { IncidentReportSnapshot } from "@meridian/core";
import { and, asc, eq, gte, lte, ne, or, sql } from "drizzle-orm";
import type { Db } from "../db/connect";
import { incidentReports, incidents } from "../db/schema";

/** Nigeria has no daylight saving: local day = UTC + 1 hour. */
export function nigeriaDay(at: Date): string {
  return new Date(at.getTime() + 60 * 60 * 1000).toISOString().slice(0, 10);
}

/** A report joins an active incident within this rolling window of its latest report. */
export const CLUSTER_WINDOW_MS = 20 * 60 * 1000;
/** Different wards only cluster when the report is this close to the incident point. */
export const CLUSTER_RADIUS_M = 2_000;

export type IncidentTx = Parameters<Parameters<Db["transaction"]>[0]>[0];

export interface AssignReportResult {
  incidentId: string;
  /** True when this report opened a new incident. */
  createdIncident: boolean;
}

interface Candidate {
  id: string;
  wardId: string;
  point: { x: number; y: number } | null;
  accuracyM: number | null;
  firstReportAt: Date;
  lastReportAt: Date;
  distanceM: number | null;
}

/**
 * Attach an analysed report to an incident, or open a new one.
 *
 * PRD v0.4 (reports that name a place): one incident per place, per type the
 * observer chose, per Nigeria-time day. A report of the same type from the
 * next polling unit stays separate. Dismissed incidents don't collect more.
 *
 * Older policy, kept for reports without a place (documented in docs/demilade.md):
 * - only incidents that are not dismissed are candidates;
 * - the report must be within 20 minutes of the incident's latest report;
 * - within that window, a report in the same ward always matches, otherwise
 *   it must be within 2 km of the incident's first known point.
 *
 * A transaction-scoped advisory lock serialises clustering, so two reports
 * submitted at once cannot both conclude that no incident exists.
 */
export async function assignReportToIncident(
  db: Db,
  input: IncidentReportSnapshot,
): Promise<AssignReportResult> {
  return db.transaction((tx) => assignReportToIncidentInTx(tx, input));
}

/**
 * Variant for callers already inside a transaction (Noah's ingest). The
 * advisory lock is transaction-scoped, so joining the caller's transaction is
 * safe and keeps the report row and incident membership atomic.
 */
export async function assignReportToIncidentInTx(
  tx: IncidentTx,
  input: IncidentReportSnapshot,
): Promise<AssignReportResult> {
  const report = IncidentReportSnapshot.parse(input);
  if (report.status === "rejected") {
    throw new Error("A rejected report cannot join an incident");
  }

  const capturedAt = new Date(report.capturedAt);
  const reportPoint = report.location
    ? { x: report.location.point.lng, y: report.location.point.lat }
    : null;
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext('meridian:incident-clustering'))`);

  // Retried ingest jobs must not create a second membership row.
  const [already] = await tx
    .select({ incidentId: incidentReports.incidentId })
    .from(incidentReports)
    .where(eq(incidentReports.reportId, report.reportId))
    .limit(1);
  if (already) return { incidentId: already.incidentId, createdIncident: false };

  const placeType = report.observerType ?? report.classifier?.type ?? "other";
  const day = nigeriaDay(capturedAt);
  const candidate = report.placeId
    ? await findPlaceCandidate(tx, report.placeId, placeType, day)
    : await findCandidate(tx, report, capturedAt);
  let incidentId: string;
  let createdIncident = false;

  if (candidate) {
    incidentId = candidate.id;
    await tx
      .update(incidents)
      .set({
        firstReportAt: capturedAt < candidate.firstReportAt ? capturedAt : candidate.firstReportAt,
        lastReportAt: capturedAt > candidate.lastReportAt ? capturedAt : candidate.lastReportAt,
        point: candidate.point ?? reportPoint,
        accuracyM: candidate.accuracyM ?? report.location?.accuracyM ?? null,
        updatedAt: new Date(),
      })
      .where(eq(incidents.id, candidate.id));
  } else {
    const [created] = await tx
      .insert(incidents)
      .values({
        status: "open",
        // v0.4 trusts the observer's choice; the classifier only hints.
        type: report.placeId
          ? placeType
          : (report.classifier?.type ?? report.observerType ?? "other"),
        typeConfirmed: false,
        wardId: report.wardId,
        placeId: report.placeId ?? null,
        day: report.placeId ? day : null,
        point: reportPoint,
        accuracyM: report.location?.accuracyM ?? null,
        firstReportAt: capturedAt,
        lastReportAt: capturedAt,
      })
      .returning({ id: incidents.id });
    if (!created) throw new Error("incident insert returned no row");
    incidentId = created.id;
    createdIncident = true;
  }

  await tx.insert(incidentReports).values({
    reportId: report.reportId,
    incidentId,
    pseudonymHash: report.pseudonymHash,
    deviceThumbprint: report.deviceThumbprint,
    capturedAt,
    wardId: report.wardId,
    placeId: report.placeId ?? null,
    point: reportPoint,
    accuracyM: report.location?.accuracyM ?? null,
    status: report.status,
    captureType: report.captureType,
    observerType: report.observerType,
    classifier: report.classifier,
    liveness: report.liveness,
    duress: report.duress,
    mediaBlobKey: report.mediaBlobKey,
  });

  return { incidentId, createdIncident };
}

async function findPlaceCandidate(
  tx: IncidentTx,
  placeId: string,
  type: NonNullable<IncidentReportSnapshot["observerType"]>,
  day: string,
): Promise<Candidate | undefined> {
  const [row] = await tx
    .select({
      id: incidents.id,
      wardId: incidents.wardId,
      point: incidents.point,
      accuracyM: incidents.accuracyM,
      firstReportAt: incidents.firstReportAt,
      lastReportAt: incidents.lastReportAt,
    })
    .from(incidents)
    .where(
      and(
        eq(incidents.placeId, placeId),
        eq(incidents.type, type),
        eq(incidents.day, day),
        ne(incidents.status, "dismissed"),
      ),
    )
    .orderBy(asc(incidents.firstReportAt))
    .limit(1);
  return row ? { ...row, distanceM: null } : undefined;
}

async function findCandidate(
  tx: IncidentTx,
  report: IncidentReportSnapshot,
  capturedAt: Date,
): Promise<Candidate | undefined> {
  const from = new Date(capturedAt.getTime() - CLUSTER_WINDOW_MS);
  const to = new Date(capturedAt.getTime() + CLUSTER_WINDOW_MS);
  const location = report.location;

  const proximity = location
    ? sql`ST_DWithin(
        ${incidents.point}::geography,
        ST_SetSRID(ST_MakePoint(${location.point.lng}, ${location.point.lat}), 4326)::geography,
        ${CLUSTER_RADIUS_M}
      )`
    : sql`false`;
  const distance = location
    ? sql<number>`ST_Distance(
        ${incidents.point}::geography,
        ST_SetSRID(ST_MakePoint(${location.point.lng}, ${location.point.lat}), 4326)::geography
      )`
    : sql<number | null>`null`;

  const rows = await tx
    .select({
      id: incidents.id,
      wardId: incidents.wardId,
      point: incidents.point,
      accuracyM: incidents.accuracyM,
      firstReportAt: incidents.firstReportAt,
      lastReportAt: incidents.lastReportAt,
      distanceM: distance,
    })
    .from(incidents)
    .where(
      and(
        ne(incidents.status, "dismissed"),
        gte(incidents.lastReportAt, from),
        lte(incidents.lastReportAt, to),
        or(eq(incidents.wardId, report.wardId), proximity),
      ),
    )
    .limit(25);

  return rows
    .filter(
      (row) =>
        row.wardId === report.wardId ||
        (row.distanceM !== null && row.distanceM <= CLUSTER_RADIUS_M),
    )
    .sort((a, b) => {
      const aSameWard = a.wardId === report.wardId ? 0 : 1;
      const bSameWard = b.wardId === report.wardId ? 0 : 1;
      if (aSameWard !== bSameWard) return aSameWard - bSameWard;

      const aGap = Math.abs(a.lastReportAt.getTime() - capturedAt.getTime());
      const bGap = Math.abs(b.lastReportAt.getTime() - capturedAt.getTime());
      if (aGap !== bGap) return aGap - bGap;

      return (a.distanceM ?? 0) - (b.distanceM ?? 0);
    })[0];
}
