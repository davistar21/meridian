import { ListAccessLogQuery, ListAccessLogResponse } from "@meridian/core";
import { requireRole } from "@/server/auth/session";
import { listAccessLog } from "@/server/custody/log";
import { getDb } from "@/server/db/client";
import { parseQuery, route } from "@/server/http/route";

/** GET /api/access-log - the custody log, newest first (admin, legal). */
export const GET = route(async ({ req }) => {
  const db = getDb();
  await requireRole(req, db, ["admin", "legal"]);
  const query = parseQuery(req, ListAccessLogQuery);
  return ListAccessLogResponse.parse(await listAccessLog(db, query));
});
