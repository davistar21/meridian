import { LocateQuery, LocateResponse } from "@meridian/core";
import { requireRole, STAFF } from "@/server/auth/session";
import { getDb } from "@/server/db/client";
import { locate } from "@/server/geo/service";
import { parseQuery, route } from "@/server/http/route";

/** GET /api/geo/locate?lat=&lng= - nearest polling unit and ward for the capture screen. */
export const GET = route(async ({ req }) => {
  const db = getDb();
  await requireRole(req, db, STAFF);
  const { lat, lng } = parseQuery(req, LocateQuery);
  return LocateResponse.parse(await locate(db, lat, lng));
});
