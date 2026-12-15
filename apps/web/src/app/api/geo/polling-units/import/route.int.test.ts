import { ImportPollingUnitsResponse } from "@meridian/core";
import { eq, like, sql } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";
import { noParams, requestAs, testDb } from "../../../../../../test/helpers";
import { POST } from "./route";
import { lgas, pollingUnits, states, wards } from "@/server/db/schema";

// State 37 doesn't collide with the synthetic seed (38, 39).
const rows = [
  {
    code: "37-01-01-001",
    name: "Test School A",
    wardName: "Ward One",
    lgaName: "Test LGA",
    stateName: "Test State",
    lat: 9.0,
    lng: 7.0,
  },
  {
    code: "37-01-01-002",
    name: "Test School B",
    wardName: "Ward One",
    lgaName: "Test LGA",
    stateName: "Test State",
    lat: 9.2,
    lng: 7.2,
  },
  {
    code: "37-01-02-001",
    name: "Test Hall",
    wardName: "Ward Two",
    lgaName: "Test LGA",
    stateName: "Test State",
    lat: 9.5,
    lng: 7.5,
  },
];

const post = (body: unknown, role: "admin" | "vetted_analyst" = "admin") =>
  POST(
    requestAs(role, "/api/geo/polling-units/import", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
    noParams,
  );

async function cleanup() {
  const db = testDb();
  await db.delete(pollingUnits).where(like(pollingUnits.code, "37-%"));
  await db.delete(wards).where(like(wards.code, "37-%"));
  await db.delete(lgas).where(like(lgas.code, "37-%"));
  await db.delete(states).where(eq(states.code, "37"));
}

describe("POST /api/geo/polling-units/import", () => {
  afterEach(cleanup);

  it("is for admins only", async () => {
    expect((await post({ rows }, "vetted_analyst")).status).toBe(403);
  });

  it("previews without writing", async () => {
    const res = await post({ rows, dryRun: true });
    expect(ImportPollingUnitsResponse.parse(await res.json())).toMatchObject({
      dryRun: true,
      newStates: 1,
      newLgas: 1,
      newWards: 2,
      newPollingUnits: 3,
    });
    expect(await testDb().select().from(states).where(eq(states.code, "37"))).toHaveLength(0);
  });

  it("creates the hierarchy, then updates by code", async () => {
    await post({ rows });
    const [ward] = await testDb()
      .select({
        name: wards.name,
        x: sql<number>`st_x(${wards.centroid})`,
        y: sql<number>`st_y(${wards.centroid})`,
      })
      .from(wards)
      .where(eq(wards.code, "37-01-01"));
    expect(ward?.name).toBe("Ward One");
    // The centroid of its two units, not the first unit's point.
    expect(ward?.x).toBeCloseTo(7.1);
    expect(ward?.y).toBeCloseTo(9.1);

    const again = await post({
      rows: [{ ...rows[0], name: "Test School A (renamed)" }, rows[1], rows[2]],
    });
    expect(ImportPollingUnitsResponse.parse(await again.json())).toMatchObject({
      newStates: 0,
      newPollingUnits: 0,
      updatedPollingUnits: 1,
      unchangedPollingUnits: 2,
    });
  });

  it("refuses bad codes, swapped coordinates and duplicates", async () => {
    expect((await post({ rows: [{ ...rows[0], code: "37-1-1-1" }] })).status).toBe(400);
    expect((await post({ rows: [{ ...rows[0], lat: 7.0, lng: 39 }] })).status).toBe(400);
    expect((await post({ rows: [rows[0], rows[0]] })).status).toBe(400);
  });
});
