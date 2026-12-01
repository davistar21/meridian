import { eq } from "drizzle-orm";
import { PublicSummaryResponse } from "@meridian/core";
import { describe, expect, it } from "vitest";
import { noParams, requestAs, testDb } from "../../../../../test/helpers";
import { states } from "@/server/db/schema";
import { GET } from "./route";

async function stateId() {
  const [state] = await testDb().select().from(states).where(eq(states.code, "DS-ALPHA"));
  return state!.id;
}

describe("GET /api/public/summary", () => {
  it("serves aggregate counts signed out, marked as mock", async () => {
    const res = await GET(requestAs(null, "/api/public/summary"), noParams);
    expect(res.status).toBe(200);
    expect(res.headers.get("x-meridian-mock")).toBe("1");
    const body = PublicSummaryResponse.parse(await res.json());
    expect(body.items).toHaveLength(6);
    expect(body.delayedByHours).toBe(24);
  });

  it("contains no locations", async () => {
    const res = await GET(requestAs(null, "/api/public/summary"), noParams);
    expect(JSON.stringify(await res.json())).not.toContain("location");
  });

  it("filters by state", async () => {
    const res = await GET(
      requestAs(null, `/api/public/summary?stateId=${await stateId()}`),
      noParams,
    );
    const body = PublicSummaryResponse.parse(await res.json());
    expect(body.items).toHaveLength(3);
    expect(body.items.every((i) => i.stateName === "Demo State Alpha")).toBe(true);
  });

  it("returns 400 for a malformed stateId", async () => {
    const res = await GET(requestAs(null, "/api/public/summary?stateId=nope"), noParams);
    expect(res.status).toBe(400);
  });
});
