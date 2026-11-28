import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { testDb } from "../../../test/helpers";
import { lgas } from "../db/schema";
import { ApiError } from "../http/errors";
import { listWards } from "./service";

describe("listWards", () => {
  it("returns the LGA's wards in code order with lat/lng centroids", async () => {
    const db = testDb();
    const [lga] = await db.select().from(lgas).where(eq(lgas.code, "DS-ALPHA-L1"));
    const wards = await listWards(db, lga!.id);
    expect(wards).toHaveLength(5);
    expect(wards.map((w) => w.code)).toEqual([...wards.map((w) => w.code)].sort());
    expect(wards[0]!.centroid.lat).toBeGreaterThan(5);
    expect(wards[0]!.centroid.lat).toBeLessThan(8);
  });

  it("throws not_found for an unknown LGA", async () => {
    await expect(listWards(testDb(), "11111111-1111-4111-8111-111111111111")).rejects.toThrow(
      ApiError,
    );
  });
});
