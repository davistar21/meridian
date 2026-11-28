import type { HealthResponse } from "@meridian/core";
import { sql } from "drizzle-orm";
import { getDb } from "@/server/db/client";
import { env } from "@/server/env";
import { route } from "@/server/http/route";
import { getBlobStore } from "@/server/storage/blob";

/** GET /api/health - 200 when everything is up, 503 when degraded. */
export const GET = route(async () => {
  const [database, blob] = await Promise.all([
    getDb()
      .execute(sql`select 1`)
      .then(() => "ok" as const)
      .catch(() => "down" as const),
    getBlobStore()
      .ping()
      .then((ok) => (ok ? ("ok" as const) : ("down" as const))),
  ]);
  const status = database === "ok" && blob === "ok" ? "ok" : "degraded";
  const body: HealthResponse = { status, checks: { database, blob }, version: env().APP_VERSION };
  return Response.json(body, { status: status === "ok" ? 200 : 503 });
});
