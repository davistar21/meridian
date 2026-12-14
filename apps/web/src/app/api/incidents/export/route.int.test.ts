import { beforeEach, describe, expect, it } from "vitest";
import { noParams, requestAs, resetIncidents } from "../../../../../test/helpers";
import { parseCsv } from "@/lib/accreditation/roster";
import { GET } from "./route";

interface Feature {
  id: string;
  geometry: { type: string; coordinates: [number, number] };
  properties: { precision: string; accuracy_m: number | null; ward_name: string };
}

async function geojson(role: "volunteer" | "vetted_analyst" | "legal", query = "") {
  const res = await GET(requestAs(role, `/api/incidents/export?format=geojson${query}`), noParams);
  expect(res.status).toBe(200);
  expect(res.headers.get("content-type")).toBe("application/geo+json");
  return (await res.json()) as { type: string; features: Feature[] };
}

describe("GET /api/incidents/export", () => {
  beforeEach(resetIncidents);

  it("downloads a CSV with a header row and one line per incident", async () => {
    const res = await GET(requestAs("volunteer", "/api/incidents/export"), noParams);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-disposition")).toMatch(/attachment; filename=".+\.csv"/);
    const [head, ...rows] = parseCsv(await res.text());
    expect(head?.slice(0, 3)).toEqual(["id", "type", "review"]);
    expect(rows).toHaveLength(6);
    expect(rows.every((r) => r[head!.indexOf("precision")] === "ward")).toBe(true);
    expect(rows.every((r) => r[head!.indexOf("accuracy_m")] === "")).toBe(true);
  });

  it("gives volunteers ward centroids and analysts exact points", async () => {
    const volunteer = await geojson("volunteer");
    expect(volunteer.type).toBe("FeatureCollection");
    expect(volunteer.features.every((f) => f.properties.precision === "ward")).toBe(true);
    expect(volunteer.features[0]?.properties.ward_name).not.toBe("");

    const analyst = await geojson("vetted_analyst");
    expect(analyst.features.every((f) => f.properties.precision === "exact")).toBe(true);
    const [lng, lat] = analyst.features[0]!.geometry.coordinates;
    // Lagos: longitude first, as RFC 7946 says.
    expect(lng).toBeGreaterThan(2);
    expect(lat).toBeGreaterThan(6);
  });

  it("exports only what legal was sent", async () => {
    const legal = await geojson("legal");
    expect(legal.features.map((f) => f.id).sort()).toEqual([
      "00000000-0000-4000-8000-000000000001",
      "00000000-0000-4000-8000-000000000003",
    ]);
  });

  it("applies the queue's filters", async () => {
    const all = await geojson("volunteer");
    const type = all.features[0]!.properties as unknown as { type: string };
    const filtered = await geojson("volunteer", `&type=${type.type}`);
    expect(filtered.features.length).toBeGreaterThan(0);
    expect(filtered.features.length).toBeLessThanOrEqual(all.features.length);
  });

  it("refuses anyone who isn't signed in", async () => {
    const res = await GET(requestAs(null, "/api/incidents/export"), noParams);
    expect(res.status).toBe(401);
  });
});
