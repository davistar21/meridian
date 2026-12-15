import { CreateWebhookRequest, CreateWebhookResponse, ListWebhooksResponse } from "@meridian/core";
import { requireRole } from "@/server/auth/session";
import { getDb } from "@/server/db/client";
import { parseBody, route } from "@/server/http/route";
import { createWebhook, listWebhooks } from "@/server/integrations/webhooks";

/** GET /api/webhooks - admin only. Secrets are never listed. */
export const GET = route(async ({ req }) => {
  const db = getDb();
  await requireRole(req, db, ["admin"]);
  return ListWebhooksResponse.parse({ items: await listWebhooks(db) });
});

/** POST /api/webhooks - admin only. Returns the signing secret exactly once. */
export const POST = route(async ({ req }) => {
  const db = getDb();
  const session = await requireRole(req, db, ["admin"]);
  const input = await parseBody(req, CreateWebhookRequest);
  return Response.json(
    CreateWebhookResponse.parse(await createWebhook(db, session.userId, input)),
    {
      status: 201,
    },
  );
});
