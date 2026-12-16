import "server-only";
import { randomBytes } from "node:crypto";
import {
  DeliverWebhookJob,
  IncidentReviewedPayload,
  type CreateWebhookRequest,
  type ListWebhookDeliveriesResponse,
  type ReviewDecision,
  type UpdateWebhookRequest,
  type Webhook,
  type WebhookEnvelope,
  type WebhookEventName,
  WEBHOOK_MAX_ATTEMPTS,
} from "@meridian/core";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import type { Db } from "../db/connect";
import {
  incidentReports,
  incidents,
  pollingUnits,
  wards,
  webhookDeliveries,
  webhooks,
} from "../db/schema";
import { ApiError, notFound } from "../http/errors";
import { incidentCounts } from "../incidents/counts";
import { enqueue } from "../jobs/enqueue";

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
type Writer = Db | Tx;

const RECENT_DELIVERIES = 20;

/**
 * Deployed, a webhook must use https and must not point at this machine.
 * Admins set these, but a typo shouldn't turn Meridian into a probe of its
 * own network. Development allows http so a local receiver works.
 */
export function checkUrl(raw: string, production = process.env.NODE_ENV === "production"): void {
  const url = new URL(raw);
  if (!production) return;
  if (url.protocol !== "https:") throw new ApiError("bad_request", "Use an https address");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    /^(127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|0\.)/.test(host) ||
    host === "::1"
  ) {
    throw new ApiError("bad_request", "Use a public address");
  }
}

const newSecret = () => `whsec_${randomBytes(32).toString("base64url")}`;

async function lastDeliveries(db: Db, ids: string[]) {
  if (ids.length === 0) return new Map<string, Webhook["lastDelivery"]>();
  const rows = await db
    .selectDistinctOn([webhookDeliveries.webhookId], {
      webhookId: webhookDeliveries.webhookId,
      at: webhookDeliveries.createdAt,
      status: webhookDeliveries.status,
      responseStatus: webhookDeliveries.responseStatus,
    })
    .from(webhookDeliveries)
    .where(inArray(webhookDeliveries.webhookId, ids))
    .orderBy(webhookDeliveries.webhookId, desc(webhookDeliveries.createdAt));
  return new Map(
    rows.map((r) => [
      r.webhookId,
      {
        at: r.at.toISOString(),
        status: r.status as NonNullable<Webhook["lastDelivery"]>["status"],
        responseStatus: r.responseStatus,
      },
    ]),
  );
}

type Row = typeof webhooks.$inferSelect;

function view(row: Row, last: Webhook["lastDelivery"] = null): Webhook {
  return {
    id: row.id,
    name: row.name,
    url: row.url,
    events: row.events as Webhook["events"],
    active: row.active,
    createdAt: row.createdAt.toISOString(),
    lastDelivery: last,
  };
}

export async function listWebhooks(db: Db): Promise<Webhook[]> {
  const rows = await db.select().from(webhooks).orderBy(desc(webhooks.createdAt));
  const last = await lastDeliveries(
    db,
    rows.map((r) => r.id),
  );
  return rows.map((r) => view(r, last.get(r.id) ?? null));
}

export async function createWebhook(db: Db, userId: string, input: CreateWebhookRequest) {
  checkUrl(input.url);
  const secret = newSecret();
  const [row] = await db
    .insert(webhooks)
    .values({ name: input.name, url: input.url, secret, events: input.events, createdBy: userId })
    .returning();
  if (!row) throw new Error("webhook insert returned no row");
  return { webhook: view(row), secret };
}

export async function updateWebhook(db: Db, id: string, input: UpdateWebhookRequest) {
  const [row] = await db
    .update(webhooks)
    .set({ ...input, updatedAt: new Date() })
    .where(eq(webhooks.id, id))
    .returning();
  if (!row) throw notFound("Webhook");
  const last = await lastDeliveries(db, [id]);
  return view(row, last.get(id) ?? null);
}

export async function deleteWebhook(db: Db, id: string): Promise<void> {
  const [row] = await db.delete(webhooks).where(eq(webhooks.id, id)).returning({ id: webhooks.id });
  if (!row) throw notFound("Webhook");
}

export async function listDeliveries(db: Db, id: string): Promise<ListWebhookDeliveriesResponse> {
  const [hook] = await db.select({ id: webhooks.id }).from(webhooks).where(eq(webhooks.id, id));
  if (!hook) throw notFound("Webhook");
  const rows = await db
    .select()
    .from(webhookDeliveries)
    .where(eq(webhookDeliveries.webhookId, id))
    .orderBy(desc(webhookDeliveries.createdAt))
    .limit(RECENT_DELIVERIES);
  return {
    items: rows.map((r) => ({
      id: r.id,
      event: r.event as WebhookEventName,
      status: r.status as ListWebhookDeliveriesResponse["items"][number]["status"],
      attempts: r.attempts,
      responseStatus: r.responseStatus,
      lastError: r.lastError,
      createdAt: r.createdAt.toISOString(),
      deliveredAt: r.deliveredAt?.toISOString() ?? null,
    })),
  };
}

/** Writes one delivery row and its job. Pass the transaction so both commit with the event. */
async function queueDelivery(
  db: Writer,
  webhookId: string,
  event: WebhookEventName,
  data: WebhookEnvelope["data"],
): Promise<string> {
  const [row] = await db
    .insert(webhookDeliveries)
    .values({ webhookId, event, body: "" })
    .returning({ id: webhookDeliveries.id, createdAt: webhookDeliveries.createdAt });
  if (!row) throw new Error("delivery insert returned no row");
  const envelope: WebhookEnvelope = {
    id: row.id,
    event,
    createdAt: row.createdAt.toISOString(),
    data,
  };
  await db
    .update(webhookDeliveries)
    .set({ body: JSON.stringify(envelope) })
    .where(eq(webhookDeliveries.id, row.id));
  await enqueue(db, "deliver_webhook", DeliverWebhookJob.parse({ deliveryId: row.id }), {
    maxAttempts: WEBHOOK_MAX_ATTEMPTS,
  });
  return row.id;
}

/** POST /api/webhooks/:id/test - a ping with no incident data. Only for a webhook that is on. */
export async function sendTest(db: Db, id: string): Promise<string> {
  const [hook] = await db
    .select({ id: webhooks.id, active: webhooks.active })
    .from(webhooks)
    .where(eq(webhooks.id, id));
  if (!hook) throw notFound("Webhook");
  if (!hook.active) throw new ApiError("conflict", "Turn the webhook on to send a test");
  return queueDelivery(db, id, "ping", { message: "Test from Meridian. No incident data." });
}

/**
 * Called inside the review transaction. Ward-level facts only: the strict
 * payload schema refuses a point, a media link or a code name.
 */
export async function emitIncidentReviewed(
  tx: Writer,
  incidentId: string,
  decision: Pick<ReviewDecision, "at" | "outcome" | "escalatedTo">,
): Promise<number> {
  const subscribers = await tx
    .select({ id: webhooks.id })
    .from(webhooks)
    .where(and(eq(webhooks.active, true), sql`'incident.reviewed' = any(${webhooks.events})`));
  if (subscribers.length === 0) return 0;

  const [row] = await tx
    .select({
      id: incidents.id,
      type: incidents.type,
      wardId: wards.id,
      wardName: wards.name,
      placeCode: pollingUnits.code,
      placeName: pollingUnits.name,
      firstReportAt: incidents.firstReportAt,
      lastReportAt: incidents.lastReportAt,
    })
    .from(incidents)
    .innerJoin(wards, eq(wards.id, incidents.wardId))
    .leftJoin(pollingUnits, eq(pollingUnits.id, incidents.placeId))
    .where(eq(incidents.id, incidentId));
  if (!row) throw notFound("Incident");
  const reports = await tx
    .select({
      status: incidentReports.status,
      pseudonymHash: incidentReports.pseudonymHash,
      deviceThumbprint: incidentReports.deviceThumbprint,
      duress: incidentReports.duress,
    })
    .from(incidentReports)
    .where(eq(incidentReports.incidentId, incidentId));
  const counts = incidentCounts(reports);

  const data = IncidentReviewedPayload.parse({
    id: row.id,
    type: row.type,
    outcome: decision.outcome,
    escalatedTo: decision.escalatedTo,
    reviewedAt: decision.at,
    ward: { id: row.wardId, name: row.wardName },
    place: row.placeCode && row.placeName ? { code: row.placeCode, name: row.placeName } : null,
    witnesses: counts.witnessCount,
    duress: counts.duress,
    firstReportAt: row.firstReportAt.toISOString(),
    lastReportAt: row.lastReportAt.toISOString(),
  });
  for (const hook of subscribers) await queueDelivery(tx, hook.id, "incident.reviewed", data);
  return subscribers.length;
}
