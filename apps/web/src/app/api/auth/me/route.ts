import { MeResponse } from "@meridian/core";
import { staffById } from "@/server/auth/service";
import { requireRole, STAFF } from "@/server/auth/session";
import { getDb } from "@/server/db/client";
import { unauthenticated } from "@/server/http/errors";
import { route } from "@/server/http/route";

/** GET /api/auth/me - the signed-in staff member. */
export const GET = route(async ({ req }) => {
  const db = getDb();
  const session = await requireRole(req, db, STAFF);
  const user = await staffById(db, session.userId);
  if (!user) throw unauthenticated();
  return MeResponse.parse({ user });
});
