import { eq } from "drizzle-orm";
import { ErrorEnvelope, ListLgasResponse } from "@meridian/core";
import { describe, expect, it } from "vitest";
import { noParams, requestAs, testDb } from "../../../../../test/helpers";
import { states } from "@/server/db/schema";
import { GET } from "./route";

async function stateId() {
  const [state] = await testDb().select().from(states).where(eq(states.code, "DS-ALPHA"));
  return state!.id;
}

describe("GET /api/geo/lgas", () => {
  it("returns the state's LGAs for a signed-in staff member", async () => {
    const res = await GET(
      requestAs("volunteer", `/api/geo/lgas?stateId=${await stateId()}`),
      noParams,
    );
    expect(res.status).toBe(200);
    expect(ListLgasResponse.parse(await res.json()).items).toHaveLength(3);
  });

  it("rejects signed-out requests", async () => {
    const res = await GET(requestAs(null, `/api/geo/lgas?stateId=${await stateId()}`), noParams);
    expect(res.status).toBe(401);
  });

  it("returns 400 for a malformed stateId", async () => {
    const res = await GET(requestAs("volunteer", "/api/geo/lgas?stateId=nope"), noParams);
    expect(res.status).toBe(400);
    expect(ErrorEnvelope.parse(await res.json()).error.code).toBe("bad_request");
  });

  it("returns 404 for an unknown state", async () => {
    const res = await GET(
      requestAs("volunteer", "/api/geo/lgas?stateId=11111111-1111-4111-8111-111111111111"),
      noParams,
    );
    expect(res.status).toBe(404);
  });
});
