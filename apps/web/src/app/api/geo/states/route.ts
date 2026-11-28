import { ListStatesResponse } from "@meridian/core";
import { requireRole, STAFF } from "@/server/auth/session";
import { getDb } from "@/server/db/client";
import { listStates } from "@/server/geo/service";
import { route } from "@/server/http/route";

/** GET /api/geo/states */
export const GET = route(async ({ req }) => {
  const db = getDb();
  await requireRole(req, db, STAFF);
  return ListStatesResponse.parse({ items: await listStates(db) });
});
