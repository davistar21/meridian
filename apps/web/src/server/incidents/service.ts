import "server-only";
import type {
  IncidentDetail,
  IncidentReview,
  IncidentSummary,
  ListIncidentsQuery,
  ListIncidentsResponse,
  ReportSummary,
  Role,
  ReviewDecision,
  ReviewIncidentRequest,
  ReviewIncidentResponse,
  SubmitReviewRequest,
  SubmitReviewResponse,
} from "@meridian/core";
import {
  IncidentDetail as IncidentDetailSchema,
  IncidentSummary as IncidentSummarySchema,
  ListIncidentsResponse as ListIncidentsResponseSchema,
  ReviewIncidentResponse as ReviewIncidentResponseSchema,
  SubmitReviewResponse as SubmitReviewResponseSchema,
} from "@meridian/core";
import { and, asc, desc, eq, gte, inArray, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { Session } from "../auth/session";
import type { Db } from "../db/connect";
import { incidentReports, incidents, pollingUnits, reviews, wards } from "../db/schema";
import { ApiError, forbidden, notFound } from "../http/errors";
import { logger } from "../logger";
import { getBlobStore } from "../storage/blob";
import {
  canSeePreciseLocation,
  canViewMedia,
  livenessFor,
  locationViewFor,
  placeDistanceFor,
} from "./access";
import { emitIncidentReviewed } from "../integrations/webhooks";
import { recordIncidentAccess } from "./audit";
import { incidentCounts, isCounted, type IncidentReportIdentity } from "./counts";

type IncidentPatch = Partial<
  Pick<typeof incidents.$inferInsert, "status" | "type" | "typeConfirmed" | "updatedAt">
>;

function encodeCursor(offset: number): string {
  return Buffer.from(String(offset), "utf8").toString("base64url");
}

function decodeCursor(cursor: string | undefined): number {
  if (!cursor) return 0;
  const raw = Buffer.from(cursor, "base64url").toString("utf8");
  if (!/^\d+$/.test(raw)) throw new ApiError("bad_request", "Invalid cursor");
  const offset = Number(raw);
  if (!Number.isSafeInteger(offset)) throw new ApiError("bad_request", "Invalid cursor");
  return offset;
}

interface WardPoint {
  centroid: { x: number; y: number };
}

interface IncidentRow {
  id: string;
  status: IncidentSummary["status"];
  type: IncidentSummary["type"];
  typeConfirmed: boolean;
  wardId: string;
  point: { x: number; y: number } | null;
  accuracyM: number | null;
  firstReportAt: Date;
  lastReportAt: Date;
  wardCentroid: WardPoint["centroid"];
  placeId: string | null;
  placeCode: string | null;
  placeName: string | null;
  placeWardId: string | null;
}

/** The columns every incident read needs, place included (left join). */
const incidentColumns = {
  id: incidents.id,
  status: incidents.status,
  type: incidents.type,
  typeConfirmed: incidents.typeConfirmed,
  wardId: incidents.wardId,
  point: incidents.point,
  accuracyM: incidents.accuracyM,
  firstReportAt: incidents.firstReportAt,
  lastReportAt: incidents.lastReportAt,
  wardCentroid: wards.centroid,
  placeId: incidents.placeId,
  placeCode: pollingUnits.code,
  placeName: pollingUnits.name,
  placeWardId: pollingUnits.wardId,
};

interface ReviewRow {
  incidentId: string;
  at: Date;
  byUserId: string;
  action: IncidentReview["action"];
  type: IncidentReview["type"];
  comment: string | null;
  credible: boolean | null;
  correctedType: IncidentReview["type"];
  outcome: ReviewDecision["outcome"] | null;
  escalatedTo: string | null;
}

/** v0.4 decision; reviews saved through the old API are translated. */
function decisionFor(r: ReviewRow): ReviewDecision {
  if (r.outcome) {
    return {
      at: r.at.toISOString(),
      byUserId: r.byUserId,
      credible: r.credible ?? r.outcome !== "dismiss",
      correctedType: r.correctedType,
      outcome: r.outcome,
      escalatedTo: r.escalatedTo,
      comment: r.comment,
    };
  }
  return {
    at: r.at.toISOString(),
    byUserId: r.byUserId,
    credible: r.action !== "dismiss",
    correctedType: r.action === "correct" ? r.type : null,
    outcome: r.action === "escalate" ? "escalate" : r.action === "dismiss" ? "dismiss" : "record",
    escalatedTo: null,
    comment: r.comment,
  };
}

async function loadReviews(db: Db, ids: readonly string[]): Promise<Map<string, ReviewRow[]>> {
  const map = new Map<string, ReviewRow[]>();
  if (ids.length === 0) return map;
  const rows = await db
    .select({
      incidentId: reviews.incidentId,
      at: reviews.createdAt,
      byUserId: reviews.byUserId,
      action: reviews.action,
      type: reviews.type,
      comment: reviews.comment,
      credible: reviews.credible,
      correctedType: reviews.correctedType,
      outcome: reviews.outcome,
      escalatedTo: reviews.escalatedTo,
    })
    .from(reviews)
    .where(inArray(reviews.incidentId, [...ids]))
    .orderBy(asc(reviews.createdAt), asc(reviews.id));
  for (const r of rows) map.set(r.incidentId, [...(map.get(r.incidentId) ?? []), r]);
  return map;
}

/**
 * Legal officers see only what reviewers sent them: incidents that any review
 * has sent to legal. Once sent, it stays theirs, even after they act on it.
 * Anything else reads as not found, so the role can't learn it exists.
 */
function legalMaySee(role: Role, reviewRows: readonly ReviewRow[] = []): boolean {
  return role !== "legal" || reviewRows.some((r) => decisionFor(r).outcome === "legal");
}

/** Throws not found when a legal officer asks for an incident not sent to them. */
export async function assertIncidentVisible(db: Db, id: string, session: Session): Promise<void> {
  if (session.role !== "legal") return;
  if (!legalMaySee(session.role, (await loadReviews(db, [id])).get(id))) throw notFound("Incident");
}

interface ReportIdentityRow extends IncidentReportIdentity {
  incidentId: string;
  capturedAt: Date;
  /** When the report reached the incident; compared with the latest review. */
  createdAt: Date;
}

function summaryFor(
  row: IncidentRow,
  reports: readonly ReportIdentityRow[],
  role: Role,
  reviewRows: readonly ReviewRow[] = [],
): IncidentSummary {
  const latest = reviewRows.at(-1);
  const latestReview = latest ? decisionFor(latest) : null;
  const reportsSinceReview = latest
    ? reports.filter((r) => isCounted(r) && r.createdAt > latest.at).length
    : 0;
  const place =
    row.placeId && row.placeCode && row.placeName && row.placeWardId
      ? {
          id: row.placeId,
          kind: "polling_unit" as const,
          code: row.placeCode,
          name: row.placeName,
          wardId: row.placeWardId,
        }
      : undefined;
  const counts = incidentCounts(reports);
  const first = reports.reduce<Date | null>(
    (earliest, report) =>
      earliest === null || report.capturedAt < earliest ? report.capturedAt : earliest,
    null,
  );
  const last = reports.reduce<Date | null>(
    (latest, report) =>
      latest === null || report.capturedAt > latest ? report.capturedAt : latest,
    null,
  );
  const centroid = { lat: row.wardCentroid.y, lng: row.wardCentroid.x };
  // A report can have no GPS fix. Exact roles then get the ward centroid with
  // accuracy 0 rather than a fabricated point; the UI can still show the ward.
  const point = row.point ? { lat: row.point.y, lng: row.point.x } : centroid;

  return IncidentSummarySchema.parse({
    id: row.id,
    status: row.status,
    type: row.type,
    typeConfirmed: row.typeConfirmed,
    wardId: row.wardId,
    location: locationViewFor(role, {
      wardId: row.wardId,
      centroid,
      point,
      accuracyM: row.accuracyM ?? 0,
    }),
    witnessCount: counts.witnessCount,
    multiWitness: counts.multiWitness,
    collusionFlag: counts.collusionFlag,
    duress: counts.duress,
    reportCount: counts.reportCount,
    firstReportAt: (first ?? row.firstReportAt).toISOString(),
    lastReportAt: (last ?? row.lastReportAt).toISOString(),
    place,
    latestReview,
    reportsSinceReview,
  });
}

const needsReview = (i: IncidentSummary) => !i.latestReview || (i.reportsSinceReview ?? 0) > 0;

/** A cap on one list read; the queue shows one election day at a time. */
const LIST_SCAN_LIMIT = 1000;

async function signedMediaUrl(role: Role, blobKey: string | null): Promise<string | null> {
  if (!blobKey || !canViewMedia(role)) return null;
  try {
    return await getBlobStore().createDownloadUrl(blobKey);
  } catch {
    // A storage outage should not hide the incident; the URL simply stays null.
    logger.warn("could not sign incident media URL");
    return null;
  }
}

/** GET /api/incidents */
export async function listIncidents(
  db: Db,
  query: ListIncidentsQuery,
  session: Session,
): Promise<ListIncidentsResponse> {
  const offset = decodeCursor(query.cursor);
  const filters = [
    query.status ? eq(incidents.status, query.status) : undefined,
    query.type ? eq(incidents.type, query.type) : undefined,
    query.wardId ? eq(incidents.wardId, query.wardId) : undefined,
    query.lgaId ? eq(wards.lgaId, query.lgaId) : undefined,
    query.since ? gte(incidents.lastReportAt, new Date(query.since)) : undefined,
    query.placeId ? eq(incidents.placeId, query.placeId) : undefined,
    // An incident is only visible once it has a report. This keeps reportCount
    // >= 1 and hides half-written rows.
    sql`exists (
      select 1 from ${incidentReports}
      where ${incidentReports.incidentId} = ${incidents.id}
    )`,
  ];

  const rows = await db
    .select(incidentColumns)
    .from(incidents)
    .innerJoin(wards, eq(wards.id, incidents.wardId))
    .leftJoin(pollingUnits, eq(pollingUnits.id, incidents.placeId))
    .where(and(...filters))
    .orderBy(desc(incidents.lastReportAt), asc(incidents.id))
    .limit(LIST_SCAN_LIMIT);

  const ids = rows.map((row) => row.id);
  const reportRows: ReportIdentityRow[] =
    ids.length === 0
      ? []
      : await db
          .select({
            incidentId: incidentReports.incidentId,
            status: incidentReports.status,
            pseudonymHash: incidentReports.pseudonymHash,
            deviceThumbprint: incidentReports.deviceThumbprint,
            duress: incidentReports.duress,
            capturedAt: incidentReports.capturedAt,
            createdAt: incidentReports.createdAt,
          })
          .from(incidentReports)
          .where(inArray(incidentReports.incidentId, ids));
  const reviewsByIncident = await loadReviews(db, ids);

  const byIncident = new Map<string, ReportIdentityRow[]>();
  for (const report of reportRows) {
    const list = byIncident.get(report.incidentId) ?? [];
    list.push(report);
    byIncident.set(report.incidentId, list);
  }

  const all = rows
    .flatMap((row) => {
      const reports = byIncident.get(row.id) ?? [];
      const reviewRows = reviewsByIncident.get(row.id);
      return reports.length === 0 || !legalMaySee(session.role, reviewRows)
        ? []
        : [summaryFor(row, reports, session.role, reviewRows)];
    })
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
    );
  const items = all.slice(offset, offset + query.limit);
  const hasMore = all.length > offset + query.limit;

  if (canSeePreciseLocation(session.role)) {
    await Promise.all(
      items.map((incident) =>
        recordIncidentAccess({
          actorUserId: session.userId,
          action: "view_incident_location",
          subject: { incidentId: incident.id },
        }),
      ),
    );
  }

  return ListIncidentsResponseSchema.parse({
    items,
    nextCursor: hasMore ? encodeCursor(offset + items.length) : null,
  });
}

/** GET /api/incidents/:id */
export async function getIncident(db: Db, id: string, session: Session): Promise<IncidentDetail> {
  const [row] = await db
    .select(incidentColumns)
    .from(incidents)
    .innerJoin(wards, eq(wards.id, incidents.wardId))
    .leftJoin(pollingUnits, eq(pollingUnits.id, incidents.placeId))
    .where(eq(incidents.id, id))
    .limit(1);
  if (!row) throw notFound("Incident");

  const reportWards = alias(wards, "report_wards");
  const reportPlaces = alias(pollingUnits, "report_places");
  const reportRows = await db
    .select({
      reportId: incidentReports.reportId,
      incidentId: incidentReports.incidentId,
      pseudonymHash: incidentReports.pseudonymHash,
      deviceThumbprint: incidentReports.deviceThumbprint,
      capturedAt: incidentReports.capturedAt,
      wardId: incidentReports.wardId,
      point: incidentReports.point,
      accuracyM: incidentReports.accuracyM,
      status: incidentReports.status,
      captureType: incidentReports.captureType,
      observerType: incidentReports.observerType,
      classifier: incidentReports.classifier,
      liveness: incidentReports.liveness,
      duress: incidentReports.duress,
      mediaBlobKey: incidentReports.mediaBlobKey,
      createdAt: incidentReports.createdAt,
      wardCentroid: reportWards.centroid,
      // Metres from the GPS fix to the place the observer chose; a check, never a regrouping.
      distanceFromPlaceM: sql<
        number | null
      >`case when ${incidentReports.point} is null or ${reportPlaces.location} is null then null
        else ST_Distance(${incidentReports.point}::geography, ${reportPlaces.location}::geography) end`,
    })
    .from(incidentReports)
    .innerJoin(reportWards, eq(reportWards.id, incidentReports.wardId))
    .leftJoin(reportPlaces, eq(reportPlaces.id, incidentReports.placeId))
    .where(eq(incidentReports.incidentId, id))
    .orderBy(asc(incidentReports.capturedAt), asc(incidentReports.reportId));
  if (reportRows.length === 0) throw notFound("Incident");

  const reviewRows = (await loadReviews(db, [id])).get(id) ?? [];
  if (!legalMaySee(session.role, reviewRows)) throw notFound("Incident");

  const summary = summaryFor(row, reportRows, session.role, reviewRows);

  const reports: ReportSummary[] = await Promise.all(
    reportRows.map(async (report) => {
      const mediaUrl = await signedMediaUrl(session.role, report.mediaBlobKey);
      if (mediaUrl !== null && canSeePreciseLocation(session.role)) {
        await recordIncidentAccess({
          actorUserId: session.userId,
          action: "view_incident_media",
          subject: { incidentId: id, reportId: report.reportId },
        });
      }

      const centroid = { lat: report.wardCentroid.y, lng: report.wardCentroid.x };
      const location = report.point
        ? locationViewFor(session.role, {
            wardId: report.wardId,
            centroid,
            point: { lat: report.point.y, lng: report.point.x },
            accuracyM: report.accuracyM ?? 0,
          })
        : null;

      return {
        id: report.reportId,
        status: report.status,
        captureType: report.captureType,
        capturedAt: report.capturedAt.toISOString(),
        location,
        observerType: report.observerType,
        liveness: livenessFor(session.role, report.liveness),
        classifier: report.classifier,
        distanceFromPlaceM: placeDistanceFor(
          session.role,
          report.distanceFromPlaceM === null ? null : Number(report.distanceFromPlaceM),
        ),
        duress: report.duress,
        mediaUrl,
      };
    }),
  );

  if (canSeePreciseLocation(session.role)) {
    await recordIncidentAccess({
      actorUserId: session.userId,
      action: "view_incident_location",
      subject: { incidentId: id },
    });
  }

  const incidentReviews: IncidentReview[] = reviewRows.map((review) => ({
    at: review.at.toISOString(),
    byUserId: review.byUserId,
    action: review.action,
    type: review.type,
    comment: review.comment,
  }));

  return IncidentDetailSchema.parse({
    ...summary,
    reports,
    reviews: incidentReviews,
    decisions: reviewRows.map(decisionFor),
  });
}

/** POST /api/incidents/:id/reviews */
export async function reviewIncident(
  db: Db,
  id: string,
  input: ReviewIncidentRequest,
  session: Session,
): Promise<ReviewIncidentResponse> {
  if (!["vetted_analyst", "legal"].includes(session.role)) throw forbidden();
  await assertIncidentVisible(db, id, session);

  const review = await db.transaction(async (tx) => {
    const [current] = await tx
      .select({ id: incidents.id, status: incidents.status, type: incidents.type })
      .from(incidents)
      .where(eq(incidents.id, id))
      .limit(1)
      .for("update");
    if (!current) throw notFound("Incident");

    let patch: IncidentPatch = { updatedAt: new Date() };
    let reviewType: IncidentSummary["type"] | null = input.type ?? null;

    if (input.action === "confirm") {
      const confirmedType = input.type ?? current.type;
      patch = { ...patch, status: "confirmed", type: confirmedType, typeConfirmed: true };
      reviewType = confirmedType;
    } else if (input.action === "correct") {
      if (!input.type) throw new ApiError("bad_request", "type is required when action is correct");
      patch = { ...patch, status: "confirmed", type: input.type, typeConfirmed: true };
      reviewType = input.type;
    } else if (input.action === "escalate") {
      patch = { ...patch, status: "escalated" };
    } else {
      patch = { ...patch, status: "dismissed" };
    }

    const [inserted] = await tx
      .insert(reviews)
      .values({
        incidentId: id,
        byUserId: session.userId,
        action: input.action,
        type: reviewType,
        comment: input.comment ?? null,
      })
      .returning({
        at: reviews.createdAt,
        byUserId: reviews.byUserId,
        action: reviews.action,
        type: reviews.type,
        comment: reviews.comment,
      });
    if (!inserted) throw new Error("review insert returned no row");

    await tx.update(incidents).set(patch).where(eq(incidents.id, id));
    return inserted;
  });

  const incident = await getIncident(db, id, session);
  return ReviewIncidentResponseSchema.parse({
    review: {
      at: review.at.toISOString(),
      byUserId: review.byUserId,
      action: review.action,
      type: review.type,
      comment: review.comment,
    },
    incident,
  });
}

/**
 * POST /api/incidents/:id/reviews with a v0.4 body: credible or not, the type
 * kept or corrected, and exactly one outcome. Reviews are append-only.
 */
export async function submitReview(
  db: Db,
  id: string,
  input: SubmitReviewRequest,
  session: Session,
): Promise<SubmitReviewResponse> {
  if (!["vetted_analyst", "legal"].includes(session.role)) throw forbidden();
  await assertIncidentVisible(db, id, session);

  const saved = await db.transaction(async (tx) => {
    const [current] = await tx
      .select({ id: incidents.id, type: incidents.type })
      .from(incidents)
      .where(eq(incidents.id, id))
      .limit(1)
      .for("update");
    if (!current) throw notFound("Incident");
    if (input.correctedType && input.correctedType === current.type) {
      throw new ApiError("bad_request", "The corrected type is the same as the current one");
    }

    const status: IncidentSummary["status"] =
      input.outcome === "dismiss"
        ? "dismissed"
        : input.outcome === "escalate"
          ? "escalated"
          : "confirmed";
    // The old action column stays filled so older readers keep working.
    const action: IncidentReview["action"] =
      input.outcome === "dismiss"
        ? "dismiss"
        : input.outcome === "escalate"
          ? "escalate"
          : input.correctedType
            ? "correct"
            : "confirm";

    const [inserted] = await tx
      .insert(reviews)
      .values({
        incidentId: id,
        byUserId: session.userId,
        action,
        type: input.correctedType ?? current.type,
        comment: input.comment ?? null,
        credible: input.credible,
        correctedType: input.correctedType ?? null,
        outcome: input.outcome,
        escalatedTo: input.outcome === "escalate" ? (input.escalatedTo ?? null) : null,
      })
      .returning({
        incidentId: reviews.incidentId,
        at: reviews.createdAt,
        byUserId: reviews.byUserId,
        action: reviews.action,
        type: reviews.type,
        comment: reviews.comment,
        credible: reviews.credible,
        correctedType: reviews.correctedType,
        outcome: reviews.outcome,
        escalatedTo: reviews.escalatedTo,
      });
    if (!inserted) throw new Error("review insert returned no row");

    await tx
      .update(incidents)
      .set({
        status,
        type: input.correctedType ?? current.type,
        typeConfirmed: input.credible,
        updatedAt: new Date(),
      })
      .where(eq(incidents.id, id));
    // Queued in the same transaction: no webhook fires for a review that rolled back.
    await emitIncidentReviewed(tx, id, {
      at: inserted.at.toISOString(),
      outcome: input.outcome,
      escalatedTo: inserted.escalatedTo,
    });
    return inserted;
  });

  const incident = await getIncident(db, id, session);
  return SubmitReviewResponseSchema.parse({ decision: decisionFor(saved), incident });
}
