import { IncidentDetail, ListIncidentsResponse, type Role } from "@meridian/core";
import { eq, type SQL } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { noParams, requestAs, resetIncidents, testDb } from "../../../../../test/helpers";
import { incidentReports } from "@/server/db/schema";
import { GET as LIST } from "../route";
import { GET } from "./route";

const CONFIRMED = "00000000-0000-4000-8000-000000000001";
const COLLUSION = "00000000-0000-4000-8000-000000000002";
const DURESS = "00000000-0000-4000-8000-000000000003";

const params = (id: string) => ({ params: Promise.resolve({ id }) });

describe("GET /api/incidents/:id", () => {
  beforeEach(resetIncidents);

  it("returns a seeded incident from the database", async () => {
    const res = await GET(requestAs("volunteer", `/api/incidents/${CONFIRMED}`), params(CONFIRMED));
    expect(res.status).toBe(200);
    expect(res.headers.get("x-meridian-mock")).toBeNull();
    const body = IncidentDetail.parse(await res.json());
    expect(body.id).toBe(CONFIRMED);
    expect(body.reports).toHaveLength(3);
    expect(body.reviews.length).toBeGreaterThan(0);
  });

  it("lists rejected reports but never counts them, in the list and the detail", async () => {
    const [target] = await testDb()
      .select({ id: incidentReports.reportId })
      .from(incidentReports)
      .where(eq(incidentReports.incidentId, CONFIRMED))
      .limit(1);
    const reject = (where: SQL) =>
      testDb().update(incidentReports).set({ status: "rejected" }).where(where);
    const read = async () => {
      const detail = IncidentDetail.parse(
        await (
          await GET(requestAs("volunteer", `/api/incidents/${CONFIRMED}`), params(CONFIRMED))
        ).json(),
      );
      const list = ListIncidentsResponse.parse(
        await (await LIST(requestAs("volunteer", "/api/incidents"), noParams)).json(),
      );
      return { detail, listed: list.items.find((i) => i.id === CONFIRMED) };
    };

    await reject(eq(incidentReports.reportId, target!.id));
    const one = await read();
    expect(one.detail.reports.map((r) => r.status).filter((s) => s === "rejected")).toHaveLength(1);
    for (const i of [one.detail, one.listed]) {
      expect(i).toMatchObject({ witnessCount: 2, multiWitness: false, reportCount: 2 });
    }

    await reject(eq(incidentReports.incidentId, CONFIRMED));
    const all = await read();
    expect(all.detail.reports).toHaveLength(3);
    for (const i of [all.detail, all.listed]) {
      expect(i).toMatchObject({ witnessCount: 0, reportCount: 0, status: "confirmed" });
    }
  });

  it("gives a volunteer ward precision and no media URLs", async () => {
    const res = await GET(requestAs("volunteer", `/api/incidents/${CONFIRMED}`), params(CONFIRMED));
    const body = IncidentDetail.parse(await res.json());
    expect(body.location.precision).toBe("ward");
    expect(body.reports.every((r) => r.location?.precision === "ward")).toBe(true);
    expect(body.reports.every((r) => r.mediaUrl === null)).toBe(true);
  });

  it.each(["volunteer", "admin"] as const)(
    "gives %s no distances to work back from",
    async (role) => {
      const detail = "Capture is 3120 m from the ward centroid.";
      await testDb()
        .update(incidentReports)
        .set({
          liveness: {
            verdict: "pass",
            signals: [{ name: "context", verdict: "pass", score: 0.37, detail }],
          },
        })
        .where(eq(incidentReports.incidentId, CONFIRMED));
      const read = async (as: Role) =>
        (await GET(requestAs(as, `/api/incidents/${CONFIRMED}`), params(CONFIRMED))).text();

      const hidden = await read(role);
      expect(hidden).not.toMatch(/distanceFromPlaceM|3120|0\.37/);
      expect(IncidentDetail.parse(JSON.parse(hidden)).reports[0]?.liveness?.signals).toHaveLength(
        1,
      );

      const full = await read("vetted_analyst");
      expect(full).toMatch(/"distanceFromPlaceM":\d+/);
      expect(full).toContain(detail);
    },
  );

  it("gives a vetted analyst exact points and media URLs", async () => {
    const res = await GET(
      requestAs("vetted_analyst", `/api/incidents/${CONFIRMED}`),
      params(CONFIRMED),
    );
    const body = IncidentDetail.parse(await res.json());
    expect(body.location.precision).toBe("exact");
    expect("point" in body.location).toBe(true);
    expect(body.reports.every((r) => r.mediaUrl !== null)).toBe(true);
  });

  it("gives the legal role exact points too", async () => {
    const res = await GET(requestAs("legal", `/api/incidents/${CONFIRMED}`), params(CONFIRMED));
    const body = IncidentDetail.parse(await res.json());
    expect(body.location.precision).toBe("exact");
  });

  it("hides incidents not sent to legal from the legal role", async () => {
    const OPEN = "00000000-0000-4000-8000-000000000002";
    const res = await GET(requestAs("legal", `/api/incidents/${OPEN}`), params(OPEN));
    expect(res.status).toBe(404);
  });

  it("surfaces multi-witness, collusion and duress", async () => {
    const multi = await GET(
      requestAs("volunteer", `/api/incidents/${CONFIRMED}`),
      params(CONFIRMED),
    );
    expect(IncidentDetail.parse(await multi.json()).multiWitness).toBe(true);

    const collusion = await GET(
      requestAs("volunteer", `/api/incidents/${COLLUSION}`),
      params(COLLUSION),
    );
    expect(IncidentDetail.parse(await collusion.json()).collusionFlag).toBe(true);

    const duress = await GET(requestAs("volunteer", `/api/incidents/${DURESS}`), params(DURESS));
    const duressBody = IncidentDetail.parse(await duress.json());
    expect(duressBody.duress).toBe(true);
    expect(duressBody.reports.some((r) => r.duress)).toBe(true);
  });

  it("returns 404 for an unknown incident", async () => {
    const id = "11111111-1111-4111-8111-111111111111";
    const res = await GET(requestAs("volunteer", `/api/incidents/${id}`), params(id));
    expect(res.status).toBe(404);
  });

  it("returns 400 for a malformed id", async () => {
    const res = await GET(requestAs("volunteer", "/api/incidents/nope"), params("nope"));
    expect(res.status).toBe(400);
  });

  it("rejects signed-out requests", async () => {
    const res = await GET(requestAs(null, `/api/incidents/${CONFIRMED}`), params(CONFIRMED));
    expect(res.status).toBe(401);
  });
});
