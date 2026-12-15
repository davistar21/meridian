import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("../incidents/service", () => ({ listIncidents: vi.fn() }));

const { rowsToCsv, rowsToGeoJson } = await import("./export");

const row = {
  id: "i1",
  type: "vote_buying",
  review: "needs_review",
  escalated_to: "",
  ward_id: "w1",
  ward_name: '=HYPERLINK("x")',
  place_code: "001",
  place_name: 'Oke-Ira, "Hall"',
  precision: "ward" as const,
  lat: 6.5,
  lng: 3.3,
  accuracy_m: null,
  witnesses: 3,
  reports: 4,
  multi_witness: true,
  collusion_flag: false,
  duress: false,
  first_report_at: "2027-02-18T09:00:00.000Z",
  last_report_at: "2027-02-18T09:30:00.000Z",
};

describe("incident export", () => {
  it("defuses spreadsheet formulas and quotes commas", () => {
    const csv = rowsToCsv([row]);
    expect(csv).toContain(`"'=HYPERLINK(""x"")"`);
    expect(csv).toContain(`"Oke-Ira, ""Hall"""`);
    expect(csv.split("\r\n")[1]).toContain(",6.5,3.3,,3,4,true,false,false,");
  });

  it("writes GeoJSON points as [lng, lat]", () => {
    const geo = rowsToGeoJson([row]);
    expect(geo.features[0]?.geometry.coordinates).toEqual([3.3, 6.5]);
    expect(geo.features[0]?.properties).not.toHaveProperty("lat");
  });
});
