import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { testDb } from "../../../test/helpers";
import { lgas, pollingUnits, states, wards } from "../db/schema";
import { ApiError } from "../http/errors";
import { listLgas, listPollingUnits, listStates, listWards, locate } from "./service";

const UNKNOWN_ID = "11111111-1111-4111-8111-111111111111";

describe("listWards", () => {
  it("returns the LGA's wards in code order with lat/lng centroids", async () => {
    const db = testDb();
    const [lga] = await db.select().from(lgas).where(eq(lgas.code, "DS-ALPHA-L1"));
    const result = await listWards(db, lga!.id);
    expect(result).toHaveLength(5);
    expect(result.map((w) => w.code)).toEqual([...result.map((w) => w.code)].sort());
    expect(result[0]!.centroid.lat).toBeGreaterThan(5);
    expect(result[0]!.centroid.lat).toBeLessThan(8);
  });

  it("throws not_found for an unknown LGA", async () => {
    await expect(listWards(testDb(), UNKNOWN_ID)).rejects.toThrow(ApiError);
  });
});

describe("listStates", () => {
  it("returns the seeded states in code order", async () => {
    const result = await listStates(testDb());
    expect(result).toHaveLength(2);
    expect(result.map((s) => s.code)).toEqual(["DS-ALPHA", "DS-BETA"]);
  });
});

describe("listLgas", () => {
  it("returns the state's LGAs in code order", async () => {
    const db = testDb();
    const [state] = await db.select().from(states).where(eq(states.code, "DS-ALPHA"));
    const result = await listLgas(db, state!.id);
    expect(result).toHaveLength(3);
    expect(result.every((l) => l.stateId === state!.id)).toBe(true);
  });

  it("throws not_found for an unknown state", async () => {
    await expect(listLgas(testDb(), UNKNOWN_ID)).rejects.toThrow(ApiError);
  });
});

describe("listPollingUnits", () => {
  it("returns the ward's polling units with lat/lng locations", async () => {
    const db = testDb();
    const [ward] = await db.select().from(wards).where(eq(wards.code, "DS-ALPHA-L1-W01"));
    const result = await listPollingUnits(db, ward!.id);
    expect(result).toHaveLength(10);
    expect(result[0]!.location.lat).toBeCloseTo(ward!.centroid.y, 0);
    expect(result[0]!.location.lng).toBeCloseTo(ward!.centroid.x, 0);
  });

  it("throws not_found for an unknown ward", async () => {
    await expect(listPollingUnits(testDb(), UNKNOWN_ID)).rejects.toThrow(ApiError);
  });
});

describe("locate", () => {
  it("returns the nearest polling unit and its ward for a point", async () => {
    const db = testDb();
    const [pu] = await db.select().from(pollingUnits).limit(1);
    const [ward] = await db.select().from(wards).where(eq(wards.id, pu!.wardId));

    const result = await locate(db, pu!.location.y, pu!.location.x);

    expect(result.pollingUnit.id).toBe(pu!.id);
    expect(result.ward.id).toBe(ward!.id);
    expect(result.distanceM).toBeLessThan(1);
  });

  it("reports a non-zero distance when the point is offset from the unit", async () => {
    const db = testDb();
    const [pu] = await db.select().from(pollingUnits).limit(1);

    const result = await locate(db, pu!.location.y + 0.0001, pu!.location.x + 0.0001);

    expect(result.pollingUnit.id).toBe(pu!.id);
    expect(result.distanceM).toBeGreaterThan(1);
    expect(result.distanceM).toBeLessThan(100);
  });
});
