import "server-only";
import type {
  IncidentDetail,
  IncidentReview,
  IncidentSummary,
  ListIncidentsQuery,
  ListIncidentsResponse,
  ReportSummary,
  Role,
  ReviewIncidentRequest,
  ReviewIncidentResponse,
} from "@meridian/core";
import {
  IncidentDetail as IncidentDetailSchema,
  IncidentSummary as IncidentSummarySchema,
  ListIncidentsResponse as ListIncidentsResponseSchema,
  ReviewIncidentResponse as ReviewIncidentResponseSchema,
} from "@meridian/core";
import { and, asc, desc, eq, gte, inArray, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { Session } from "../auth/session";
import type { Db } from "../db/connect";
import { incidentReports, incidents, reviews, wards } from "../db/schema";
import { ApiError, forbidden, notFound } from "../http/errors";
import { logger } from "../logger";
import { getBlobStore } from "../storage/blob";
import { canSeePreciseLocation, canViewMedia, locationViewFor } from "./access";
import { recordIncidentAccess } from "./audit";
import { incidentCounts, type IncidentReportIdentity } from "./counts";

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
}

interface ReportIdentityRow extends IncidentReportIdentity {
  incidentId: string;
  capturedAt: Date;
}

function summaryFor(
  row: IncidentRow,
  reports: readonly ReportIdentityRow[],
  role: Role,
): IncidentSummary {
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
  });
}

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
    // An incident is only visible once it has a report. This keeps reportCount
    // >= 1 and hides half-written rows.
    sql`exists (
      select 1 from ${incidentReports}
      where ${incidentReports.incidentId} = ${incidents.id}
    )`,
  ];

  const rows = await db
    .select({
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
    })
    .from(incidents)
    .innerJoin(wards, eq(wards.id, incidents.wardId))
    .where(and(...filters))
    .orderBy(desc(incidents.lastReportAt), asc(incidents.id))
    .limit(query.limit + 1)
    .offset(offset);

  const hasMore = rows.length > query.limit;
  const pageRows = rows.slice(0, query.limit);
  const ids = pageRows.map((row) => row.id);
  const reportRows: ReportIdentityRow[] =
    ids.length === 0
      ? []
      : await db
          .select({
            incidentId: incidentReports.incidentId,
            pseudonymHash: incidentReports.pseudonymHash,
            deviceThumbprint: incidentReports.deviceThumbprint,
            duress: incidentReports.duress,
            capturedAt: incidentReports.capturedAt,
          })
          .from(incidentReports)
          .where(inArray(incidentReports.incidentId, ids));

  const byIncident = new Map<string, ReportIdentityRow[]>();
  for (const report of reportRows) {
    const list = byIncident.get(report.incidentId) ?? [];
    list.push(report);
    byIncident.set(report.incidentId, list);
  }

  const items = pageRows.flatMap((row) => {
    const reports = byIncident.get(row.id) ?? [];
    return reports.length === 0 ? [] : [summaryFor(row, reports, session.role)];
  });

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
    nextCursor: hasMore ? encodeCursor(offset + pageRows.length) : null,
  });
}

/** GET /api/incidents/:id */
export async function getIncident(db: Db, id: string, session: Session): Promise<IncidentDetail> {
  const [row] = await db
    .select({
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
    })
    .from(incidents)
    .innerJoin(wards, eq(wards.id, incidents.wardId))
    .where(eq(incidents.id, id))
    .limit(1);
  if (!row) throw notFound("Incident");

  const reportWards = alias(wards, "report_wards");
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
      wardCentroid: reportWards.centroid,
    })
    .from(incidentReports)
    .innerJoin(reportWards, eq(reportWards.id, incidentReports.wardId))
    .where(eq(incidentReports.incidentId, id))
    .orderBy(asc(incidentReports.capturedAt), asc(incidentReports.reportId));
  if (reportRows.length === 0) throw notFound("Incident");

  const reviewRows = await db
    .select({
      at: reviews.createdAt,
      byUserId: reviews.byUserId,
      action: reviews.action,
      type: reviews.type,
      comment: reviews.comment,
    })
    .from(reviews)
    .where(eq(reviews.incidentId, id))
    .orderBy(asc(reviews.createdAt), asc(reviews.id));

  const summary = summaryFor(row, reportRows, session.role);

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
        liveness: report.liveness,
        classifier: report.classifier,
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
