import { ImportPollingUnitsRequest, ImportPollingUnitsResponse } from "@meridian/core";
import { requireRole } from "@/server/auth/session";
import { getDb } from "@/server/db/client";
import { importPollingUnits } from "@/server/geo/import";
import { parseBody, route } from "@/server/http/route";

/** POST /api/geo/polling-units/import - admin only. Upserts by INEC code. */
export const POST = route(async ({ req }) => {
  const db = getDb();
  await requireRole(req, db, ["admin"]);
  const { rows, dryRun } = await parseBody(req, ImportPollingUnitsRequest);
  return ImportPollingUnitsResponse.parse(await importPollingUnits(db, rows, dryRun));
});
