import { eq } from "drizzle-orm";
import { ErrorEnvelope, ListWardsResponse } from "@meridian/core";
import { describe, expect, it } from "vitest";
import { noParams, requestAs, testDb } from "../../../../../test/helpers";
import { lgas } from "@/server/db/schema";
import { GET } from "./route";

async function lgaId() {
  const [lga] = await testDb().select().from(lgas).where(eq(lgas.code, "DS-ALPHA-L1"));
  return lga!.id;
}

describe("GET /api/geo/wards", () => {
  it("returns wards for a signed-in staff member", async () => {
    const res = await GET(
      requestAs("volunteer", `/api/geo/wards?lgaId=${await lgaId()}`),
      noParams,
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("x-request-id")).toBeTruthy();
    expect(ListWardsResponse.parse(await res.json()).items).toHaveLength(5);
  });

  it("rejects signed-out requests with the error envelope", async () => {
    const res = await GET(requestAs(null, `/api/geo/wards?lgaId=${await lgaId()}`), noParams);
    expect(res.status).toBe(401);
    expect(ErrorEnvelope.parse(await res.json()).error.code).toBe("unauthenticated");
  });

  it("returns 400 with details for a malformed lgaId", async () => {
    const res = await GET(requestAs("volunteer", "/api/geo/wards?lgaId=nope"), noParams);
    expect(res.status).toBe(400);
    const body = ErrorEnvelope.parse(await res.json());
    expect(body.error.code).toBe("bad_request");
    expect(body.error.details).toBeTruthy();
  });

  it("returns 404 for an unknown LGA", async () => {
    const res = await GET(
      requestAs("volunteer", "/api/geo/wards?lgaId=11111111-1111-4111-8111-111111111111"),
      noParams,
    );
    expect(res.status).toBe(404);
  });
});
