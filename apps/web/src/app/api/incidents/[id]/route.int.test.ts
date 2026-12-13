import { IncidentDetail } from "@meridian/core";
import { beforeEach, describe, expect, it } from "vitest";
import { requestAs, resetIncidents } from "../../../../../test/helpers";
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

  it("gives a volunteer ward precision and no media URLs", async () => {
    const res = await GET(requestAs("volunteer", `/api/incidents/${CONFIRMED}`), params(CONFIRMED));
    const body = IncidentDetail.parse(await res.json());
    expect(body.location.precision).toBe("ward");
    expect(body.reports.every((r) => r.location?.precision === "ward")).toBe(true);
    expect(body.reports.every((r) => r.mediaUrl === null)).toBe(true);
  });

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
