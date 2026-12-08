import { CreateUploadResponse, b64urlDecode, sha256Hex } from "@meridian/core";
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { uploads } from "@/server/db/schema";
import { MAX_UPLOADS_PER_PSEUDONYM, MAX_UPLOAD_BYTES } from "@/server/ingest/uploads";
import { noParams, testDb } from "../../../../test/helpers";
import {
  electionDateCoveringNow,
  issueCredential,
  jsonRequest,
  seededWardIds,
} from "../../../../test/trust";
import { POST } from "./route";

let credential: Awaited<ReturnType<typeof issueCredential>>;
beforeAll(async () => {
  const [wardId] = await seededWardIds();
  credential = await issueCredential(wardId, electionDateCoveringNow());
});

const file = new TextEncoder().encode("a tiny pretend video");
const body = async (overrides: Record<string, unknown> = {}) => ({
  credential,
  kind: "media",
  sha256: await sha256Hex(file),
  byteLength: file.length,
  mimeType: "video/webm",
  ...overrides,
});
const post = async (b: unknown) => POST(jsonRequest(null, "/api/uploads", "POST", b), noParams);

describe("POST /api/uploads", () => {
  it("returns a working 30-minute upload address under a random, anonymous key", async () => {
    const res = await post(await body());
    expect(res.status).toBe(201);
    const slot = CreateUploadResponse.parse(await res.json());
    expect(slot.blobKey).toMatch(/^media\/[0-9a-f-]{36}$/);
    const minutes = (Date.parse(slot.expiresAt) - Date.now()) / 60_000;
    expect(minutes).toBeGreaterThan(29);
    expect(minutes).toBeLessThanOrEqual(30);

    const put = await fetch(slot.uploadUrl, {
      method: "PUT",
      headers: { ...slot.headers, "content-type": "video/webm" },
      body: file,
    });
    expect(put.status).toBe(201);

    const [row] = await testDb().select().from(uploads).where(eq(uploads.blobKey, slot.blobKey));
    expect(row).toMatchObject({
      kind: "media",
      declaredByteLength: file.length,
      usedByReportId: null,
    });
    expect(JSON.stringify(row)).not.toContain(credential.pseudonym);
  });

  it("refuses files over 200 MB", async () => {
    expect((await post(await body({ byteLength: MAX_UPLOAD_BYTES + 1 }))).status).toBe(400);
  });

  it("refuses a forged code name", async () => {
    const forged = {
      ...credential,
      signature: credential.signature.replace(/^./, (c) => (c === "A" ? "B" : "A")),
    };
    const res = await post(await body({ credential: forged }));
    expect(res.status).toBe(422);
  });

  it("stops at 150 lockers per code name", async () => {
    const [wardId] = await seededWardIds();
    const cred = await issueCredential(wardId, electionDateCoveringNow());
    expect((await post(await body({ credential: cred }))).status).toBe(201);
    const hash = await sha256Hex(b64urlDecode(cred.pseudonym));
    await testDb()
      .insert(uploads)
      .values(
        Array.from({ length: MAX_UPLOADS_PER_PSEUDONYM - 1 }, () => ({
          blobKey: `media/${crypto.randomUUID()}`,
          kind: "media" as const,
          pseudonymHash: hash,
          declaredSha256: "0".repeat(64),
          declaredByteLength: 1,
          mimeType: "video/webm",
          expiresAt: new Date(),
        })),
      );
    expect((await post(await body({ credential: cred }))).status).toBe(429);
  });
});
