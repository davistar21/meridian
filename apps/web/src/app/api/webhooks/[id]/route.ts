import { Id, UpdateWebhookRequest, Webhook } from "@meridian/core";
import { requireRole } from "@/server/auth/session";
import { getDb } from "@/server/db/client";
import { parseBody, route } from "@/server/http/route";
import { deleteWebhook, updateWebhook } from "@/server/integrations/webhooks";

/** PATCH /api/webhooks/:id - admin only: turn on or off, change events. */
export const PATCH = route<{ id: string }>(async ({ req, params }) => {
  const db = getDb();
  await requireRole(req, db, ["admin"]);
  const input = await parseBody(req, UpdateWebhookRequest);
  return Webhook.parse(await updateWebhook(db, Id.parse(params.id), input));
});

/** DELETE /api/webhooks/:id - admin only. Its delivery history goes with it. */
export const DELETE = route<{ id: string }>(async ({ req, params }) => {
  const db = getDb();
  await requireRole(req, db, ["admin"]);
  await deleteWebhook(db, Id.parse(params.id));
  return { ok: true };
});
