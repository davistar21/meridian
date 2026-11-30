import { PublicSummaryQuery, PublicSummaryResponse } from "@meridian/core";
import { getDb } from "@/server/db/client";
import { parseQuery, route } from "@/server/http/route";
import { publicSummary } from "@/server/mocks/public";
import { mockJson } from "@/server/mocks/response";

/** GET /api/public/summary - signed-out aggregate counts per LGA, 24h delayed, no locations. */
export const GET = route(async ({ req }) => {
  const query = parseQuery(req, PublicSummaryQuery);
  return mockJson(PublicSummaryResponse.parse(await publicSummary(getDb(), query)));
});
