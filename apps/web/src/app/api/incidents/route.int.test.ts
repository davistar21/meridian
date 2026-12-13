import { ListIncidentsResponse } from "@meridian/core";
import { beforeEach, describe, expect, it } from "vitest";
import { noParams, requestAs, resetIncidents, testDb } from "../../../../test/helpers";
import { wards } from "@/server/db/schema";
import { GET } from "./route";

async function firstWard() {
  const [ward] = await testDb().select().from(wards).orderBy(wards.code).limit(1);
  return ward!;
}

describe("GET /api/incidents", () => {
  beforeEach(resetIncidents);

  it("returns the seeded incidents from the database", async () => {
    const res = await GET(requestAs("volunteer", "/api/incidents"), noParams);
    expect(res.status).toBe(200);
    expect(res.headers.get("x-meridian-mock")).toBeNull();
    const body = ListIncidentsResponse.parse(await res.json());
    expect(body.items).toHaveLength(6);
    expect(body.nextCursor).toBeNull();
  });

  it("shows the legal role only incidents sent to legal", async () => {
    const res = await GET(requestAs("legal", "/api/incidents"), noParams);
    const body = ListIncidentsResponse.parse(await res.json());
    expect(body.items.map((i) => i.id).sort()).toEqual([
      "00000000-0000-4000-8000-000000000001",
      "00000000-0000-4000-8000-000000000003",
    ]);
  });

  it("applies ward precision for a volunteer and exact for a vetted analyst", async () => {
    const asVolunteer = await GET(requestAs("volunteer", "/api/incidents"), noParams);
    const volunteer = ListIncidentsResponse.parse(await asVolunteer.json());
    expect(volunteer.items.every((i) => i.location.precision === "ward")).toBe(true);

    const asAnalyst = await GET(requestAs("vetted_analyst", "/api/incidents"), noParams);
    const analyst = ListIncidentsResponse.parse(await asAnalyst.json());
    expect(analyst.items.every((i) => i.location.precision === "exact")).toBe(true);
  });

  it("paginates with an opaque cursor", async () => {
    const first = await GET(requestAs("volunteer", "/api/incidents?limit=2"), noParams);
    const page1 = ListIncidentsResponse.parse(await first.json());
    expect(page1.items).toHaveLength(2);
    expect(page1.nextCursor).not.toBeNull();

    const second = await GET(
      requestAs("volunteer", `/api/incidents?limit=2&cursor=${page1.nextCursor!}`),
      noParams,
    );
    const page2 = ListIncidentsResponse.parse(await second.json());
    expect(page2.items).toHaveLength(2);
    expect(page2.items[0]!.id).not.toBe(page1.items[0]!.id);
  });

  it("filters by status, type, ward and since", async () => {
    const confirmed = await GET(
      requestAs("volunteer", "/api/incidents?status=confirmed"),
      noParams,
    );
    expect(ListIncidentsResponse.parse(await confirmed.json()).items).toHaveLength(2);

    const bvas = await GET(requestAs("volunteer", "/api/incidents?type=bvas_failure"), noParams);
    expect(ListIncidentsResponse.parse(await bvas.json()).items).toHaveLength(1);

    const ward = await firstWard();
    const byWard = await GET(requestAs("volunteer", `/api/incidents?wardId=${ward.id}`), noParams);
    expect(ListIncidentsResponse.parse(await byWard.json()).items).toHaveLength(1);

    const since = await GET(
      requestAs("volunteer", "/api/incidents?since=2026-11-29T00:00:00Z"),
      noParams,
    );
    expect(ListIncidentsResponse.parse(await since.json()).items).toHaveLength(2);
  });

  it("returns 400 for an invalid filter", async () => {
    const res = await GET(requestAs("volunteer", "/api/incidents?status=nope"), noParams);
    expect(res.status).toBe(400);
  });

  it("rejects signed-out requests", async () => {
    const res = await GET(requestAs(null, "/api/incidents"), noParams);
    expect(res.status).toBe(401);
  });

  it("links fixtures to real seeded wards so the map can resolve them", async () => {
    const ward = await firstWard();
    const res = await GET(requestAs("volunteer", `/api/incidents?wardId=${ward.id}`), noParams);
    const body = ListIncidentsResponse.parse(await res.json());
    expect(body.items[0]!.wardId).toBe(ward.id);
  });
});
