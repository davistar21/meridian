import { z } from "zod";
import { IncidentType, ReviewOutcome } from "../enums";
import { Id, IsoDateTime } from "../primitives";

/**
 * Events a webhook can subscribe to. Only reviewed incidents leave Meridian:
 * an unreviewed report is an unverified claim and is never pushed out.
 */
export const WebhookEvent = z.enum(["incident.reviewed"]);
export type WebhookEvent = z.infer<typeof WebhookEvent>;

/** Every event, plus the test ping an admin can send from the settings page. */
export const WebhookEventName = z.enum([...WebhookEvent.options, "ping"]);
export type WebhookEventName = z.infer<typeof WebhookEventName>;

export const WebhookDeliveryStatus = z.enum(["pending", "retrying", "delivered", "failed"]);
export type WebhookDeliveryStatus = z.infer<typeof WebhookDeliveryStatus>;

/** Attempts per delivery, the first included. The worker backs off 2, 4, 8, 16, 32 s. */
export const WEBHOOK_MAX_ATTEMPTS = 6;

const WebhookUrl = z
  .string()
  .trim()
  .max(2048)
  .url()
  .refine((u) => /^https?:\/\//i.test(u), "Use an http or https address");

export const Webhook = z.object({
  id: Id,
  name: z.string(),
  url: z.string(),
  events: z.array(WebhookEvent),
  active: z.boolean(),
  createdAt: IsoDateTime,
  lastDelivery: z
    .object({
      at: IsoDateTime,
      status: WebhookDeliveryStatus,
      responseStatus: z.number().nullable(),
    })
    .nullable(),
});
export type Webhook = z.infer<typeof Webhook>;

export const ListWebhooksResponse = z.object({ items: z.array(Webhook) });
export type ListWebhooksResponse = z.infer<typeof ListWebhooksResponse>;

/** POST /api/webhooks (admin). */
export const CreateWebhookRequest = z.object({
  name: z.string().trim().min(1).max(80),
  url: WebhookUrl,
  events: z.array(WebhookEvent).min(1),
});
export type CreateWebhookRequest = z.infer<typeof CreateWebhookRequest>;

/** The signing secret is returned here once and never again. */
export const CreateWebhookResponse = z.object({ webhook: Webhook, secret: z.string() });
export type CreateWebhookResponse = z.infer<typeof CreateWebhookResponse>;

/** PATCH /api/webhooks/:id (admin). */
export const UpdateWebhookRequest = z
  .object({ active: z.boolean(), events: z.array(WebhookEvent).min(1) })
  .partial()
  .refine((v) => Object.keys(v).length > 0, "Nothing to change");
export type UpdateWebhookRequest = z.infer<typeof UpdateWebhookRequest>;

export const WebhookDelivery = z.object({
  id: Id,
  event: WebhookEventName,
  status: WebhookDeliveryStatus,
  attempts: z.number().int().nonnegative(),
  responseStatus: z.number().int().nullable(),
  lastError: z.string().nullable(),
  createdAt: IsoDateTime,
  deliveredAt: IsoDateTime.nullable(),
});
export type WebhookDelivery = z.infer<typeof WebhookDelivery>;

/** GET /api/webhooks/:id/deliveries (admin): the 20 most recent. */
export const ListWebhookDeliveriesResponse = z.object({ items: z.array(WebhookDelivery) });
export type ListWebhookDeliveriesResponse = z.infer<typeof ListWebhookDeliveriesResponse>;

/**
 * The body Meridian POSTs. Ward-level only: never a GPS point, media link,
 * code name or note. A receiver that needs more asks a legal officer for an
 * evidence pack.
 */
export const IncidentReviewedPayload = z
  .object({
    id: Id,
    type: IncidentType,
    outcome: ReviewOutcome,
    escalatedTo: z.string().nullable(),
    reviewedAt: IsoDateTime,
    ward: z.object({ id: Id, name: z.string() }).strict(),
    place: z.object({ code: z.string(), name: z.string() }).strict().nullable(),
    witnesses: z.number().int().nonnegative(),
    duress: z.boolean(),
    firstReportAt: IsoDateTime,
    lastReportAt: IsoDateTime,
  })
  .strict();
export type IncidentReviewedPayload = z.infer<typeof IncidentReviewedPayload>;

export const WebhookEnvelope = z.object({
  id: Id,
  event: WebhookEventName,
  createdAt: IsoDateTime,
  data: z.union([IncidentReviewedPayload, z.object({ message: z.string() }).strict()]),
});
export type WebhookEnvelope = z.infer<typeof WebhookEnvelope>;

/** The worker's `deliver_webhook` job: just the row to send. */
export const DeliverWebhookJob = z.object({ deliveryId: Id }).strict();
export type DeliverWebhookJob = z.infer<typeof DeliverWebhookJob>;
