import { CreateUploadRequest, CreateUploadResponse } from "@meridian/core";
import { getDb } from "@/server/db/client";
import { parseBody, route } from "@/server/http/route";
import { createUploadSlot } from "@/server/ingest/uploads";
import { getBlobStore } from "@/server/storage/blob";

/** POST /api/uploads - no session; pseudonym credential required. Never log the body. */
export const POST = route(async ({ req }) => {
  const input = await parseBody(req, CreateUploadRequest);
  const slot = await createUploadSlot(getDb(), getBlobStore(), input);
  return Response.json(CreateUploadResponse.parse(slot), { status: 201 });
});
