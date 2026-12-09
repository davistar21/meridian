import "server-only";
import type { PseudonymCredential } from "@meridian/core";
import { count, eq } from "drizzle-orm";
import type { Db } from "../db/client";
import { uploads } from "../db/schema";
import { ApiError } from "../http/errors";
import type { BlobStore } from "../storage/blob";
import { checkCredential } from "./credential";

/** Decided 6 Dec 2026. */
export const MAX_UPLOAD_BYTES = 200 * 1024 * 1024;
export const UPLOAD_URL_TTL_SECONDS = 30 * 60;
/** 3 files x 50 reports; a pseudonym is valid for one ward on one day. */
export const MAX_UPLOADS_PER_PSEUDONYM = 150;

export interface CreateUploadInput {
  credential: PseudonymCredential;
  kind: "media" | "sensor_log" | "voice_note";
  sha256: string;
  byteLength: number;
  mimeType: string;
}

/**
 * Hand the phone a write-only "locker" for one file. The blob key is random
 * and contains nothing about the observer.
 */
export async function createUploadSlot(
  db: Db,
  store: BlobStore,
  input: CreateUploadInput,
  now: Date = new Date(),
) {
  if (input.byteLength > MAX_UPLOAD_BYTES) {
    throw new ApiError("bad_request", `Files may be at most ${MAX_UPLOAD_BYTES} bytes`);
  }
  const cred = await checkCredential(db, input.credential, now);
  if (!cred.ok) throw new ApiError("verification_failed", cred.reason);

  const [used] = await db
    .select({ n: count() })
    .from(uploads)
    .where(eq(uploads.pseudonymHash, cred.pseudonymHash));
  if ((used?.n ?? 0) >= MAX_UPLOADS_PER_PSEUDONYM) {
    throw new ApiError("rate_limited", "Upload limit reached for today");
  }

  const blobKey = `${input.kind}/${crypto.randomUUID()}`;
  const target = await store.createUploadUrl(blobKey, {
    contentType: input.mimeType,
    ttlSeconds: UPLOAD_URL_TTL_SECONDS,
  });
  await db.insert(uploads).values({
    blobKey,
    kind: input.kind,
    pseudonymHash: cred.pseudonymHash,
    declaredSha256: input.sha256,
    declaredByteLength: input.byteLength,
    mimeType: input.mimeType,
    expiresAt: target.expiresAt,
  });
  return {
    blobKey,
    uploadUrl: target.url,
    expiresAt: target.expiresAt.toISOString(),
    headers: target.headers,
  };
}
