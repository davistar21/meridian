import { eq } from "drizzle-orm";
import { ListPollingUnitsResponse } from "@meridian/core";
import { describe, expect, it } from "vitest";
import { noParams, requestAs, testDb } from "../../../../../test/helpers";
import { wards } from "@/server/db/schema";
import { GET } from "./route";

async function wardId() {
  const [ward] = await testDb().select().from(wards).where(eq(wards.code, "DS-ALPHA-L1-W01"));
  return ward!.id;
}

describe("GET /api/geo/polling-units", () => {
  it("returns the ward's polling units for a signed-in staff member", async () => {
    const res = await GET(
      requestAs("volunteer", `/api/geo/polling-units?wardId=${await wardId()}`),
      noParams,
    );
    expect(res.status).toBe(200);
    expect(ListPollingUnitsResponse.parse(await res.json()).items).toHaveLength(10);
  });

  it("rejects signed-out requests", async () => {
    const res = await GET(
      requestAs(null, `/api/geo/polling-units?wardId=${await wardId()}`),
      noParams,
    );
    expect(res.status).toBe(401);
  });

  it("returns 404 for an unknown ward", async () => {
    const res = await GET(
      requestAs("volunteer", "/api/geo/polling-units?wardId=11111111-1111-4111-8111-111111111111"),
      noParams,
    );
    expect(res.status).toBe(404);
  });
});
