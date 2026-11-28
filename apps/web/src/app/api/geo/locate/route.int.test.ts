import { ErrorEnvelope, LocateResponse } from "@meridian/core";
import { describe, expect, it } from "vitest";
import { noParams, requestAs, testDb } from "../../../../../test/helpers";
import { pollingUnits } from "@/server/db/schema";
import { GET } from "./route";

describe("GET /api/geo/locate", () => {
  it("returns the nearest polling unit and ward for a point", async () => {
    const [pu] = await testDb().select().from(pollingUnits).limit(1);
    const res = await GET(
      requestAs("volunteer", `/api/geo/locate?lat=${pu!.location.y}&lng=${pu!.location.x}`),
      noParams,
    );
    expect(res.status).toBe(200);
    const body = LocateResponse.parse(await res.json());
    expect(body.pollingUnit.id).toBe(pu!.id);
    expect(body.ward.id).toBe(pu!.wardId);
    expect(body.distanceM).toBeLessThan(1);
  });

  it("rejects signed-out requests", async () => {
    const res = await GET(requestAs(null, "/api/geo/locate?lat=6.5&lng=3.4"), noParams);
    expect(res.status).toBe(401);
  });

  it("returns 400 when coordinates are missing or out of range", async () => {
    const missing = await GET(requestAs("volunteer", "/api/geo/locate?lat=6.5"), noParams);
    expect(missing.status).toBe(400);

    const outOfRange = await GET(
      requestAs("volunteer", "/api/geo/locate?lat=999&lng=3.4"),
      noParams,
    );
    expect(outOfRange.status).toBe(400);
    expect(ErrorEnvelope.parse(await outOfRange.json()).error.code).toBe("bad_request");
  });
});
