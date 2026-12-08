import { SubmitReportRequest, SubmitReportResponse } from "@meridian/core";
import { getDb } from "@/server/db/client";
import { parseBody, route } from "@/server/http/route";
import { submitReport } from "@/server/ingest/service";
import { getBlobStore } from "@/server/storage/blob";

/**
 * POST /api/reports - no session; pseudonym credential required.
 * Accepted and refused reports both get a normal answer; check `status`.
 * Never log the body.
 */
export const POST = route(async ({ req }) => {
  const input = await parseBody(req, SubmitReportRequest);
  return SubmitReportResponse.parse(await submitReport(getDb(), getBlobStore(), input));
});
