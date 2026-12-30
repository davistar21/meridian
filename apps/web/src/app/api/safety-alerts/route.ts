import {
  ListSafetyAlertsResponse,
  RaiseSafetyAlertRequest,
  RaiseSafetyAlertResponse,
} from "@meridian/core";
import { requireRole } from "@/server/auth/session";
import { getDb } from "@/server/db/client";
import { parseBody, route } from "@/server/http/route";
import { listSafetyAlerts, raiseSafetyAlert } from "@/server/safety/service";

/**
 * POST /api/safety-alerts - no session; pseudonym credential required.
 * Sent when an observer types the safety PIN. Never log the body.
 */
export const POST = route(async ({ req }) => {
  await raiseSafetyAlert(getDb(), await parseBody(req, RaiseSafetyAlertRequest));
  return RaiseSafetyAlertResponse.parse({ ok: true });
});

/** GET /api/safety-alerts - open alerts for the situation room. */
export const GET = route(async ({ req }) => {
  const db = getDb();
  const session = await requireRole(req, db, ["volunteer", "vetted_analyst", "admin"]);
  return ListSafetyAlertsResponse.parse({ items: await listSafetyAlerts(db, session.role) });
});
