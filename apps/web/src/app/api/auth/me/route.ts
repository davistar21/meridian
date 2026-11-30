import { MeResponse } from "@meridian/core";
import { requireRole, STAFF } from "@/server/auth/session";
import { getDb } from "@/server/db/client";
import { route } from "@/server/http/route";
import { staffFromSession } from "@/server/mocks/auth";
import { mockJson } from "@/server/mocks/response";

/** GET /api/auth/me - the signed-in staff member. */
export const GET = route(async ({ req }) => {
  const db = getDb();
  const session = await requireRole(req, db, STAFF);
  return mockJson(MeResponse.parse({ user: staffFromSession(session) }));
});
