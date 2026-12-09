import { describe, expect, it } from "vitest";
import { pollingUnits } from "../db/schema";
import { testDb } from "../../../test/helpers";
import { findPlace } from "./place";

describe("findPlace", () => {
  it("finds a polling unit's ward", async () => {
    const [unit] = await testDb().select().from(pollingUnits).limit(1);
    expect(await findPlace(testDb(), unit!.id)).toEqual({
      wardId: unit!.wardId,
      kind: "polling_unit",
    });
  });

  it("returns null for an unknown place (including collation centres, for now)", async () => {
    expect(await findPlace(testDb(), crypto.randomUUID())).toBeNull();
  });
});
