import { ErrorEnvelope, ListStatesResponse } from "@meridian/core";
import { describe, expect, it } from "vitest";
import { noParams, requestAs } from "../../../../../test/helpers";
import { GET } from "./route";

describe("GET /api/geo/states", () => {
  it("returns states for a signed-in staff member", async () => {
    const res = await GET(requestAs("volunteer", "/api/geo/states"), noParams);
    expect(res.status).toBe(200);
    expect(ListStatesResponse.parse(await res.json()).items).toHaveLength(2);
  });

  it("rejects signed-out requests with the error envelope", async () => {
    const res = await GET(requestAs(null, "/api/geo/states"), noParams);
    expect(res.status).toBe(401);
    expect(ErrorEnvelope.parse(await res.json()).error.code).toBe("unauthenticated");
  });
});
