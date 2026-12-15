import { describe, expect, it } from "vitest";
import { readPollingUnits } from "./pollingUnitCsv";

describe("readPollingUnits", () => {
  it("reads INEC-style headers and pads codes", () => {
    const csv =
      "State,LGA,Ward,Polling Unit,Delimitation,Latitude,Longitude\n" +
      'Lagos,Ikeja,Anifowoshe,"LGEA School, Oke-Ira",24/10/1/3,6.6,3.35\n';
    const parsed = readPollingUnits(csv);
    expect(parsed).toEqual({
      kind: "ok",
      problems: [],
      rows: [
        {
          code: "24-10-01-003",
          name: "LGEA School, Oke-Ira",
          wardName: "Anifowoshe",
          lgaName: "Ikeja",
          stateName: "Lagos",
          lat: 6.6,
          lng: 3.35,
        },
      ],
    });
  });

  it("reports rows without coordinates or with bad codes, by line", () => {
    const csv =
      "pu_code,pu_name,ward,lga,state,lat,lng\n" +
      "24-10-01-001,A,W,L,S,,\n" +
      "nonsense,B,W,L,S,6.5,3.3\n" +
      "24-10-01-003,C,W,L,S,3.3,6.5\n" +
      "24-10-01-004,,W,L,S,6.5,3.3\n";
    const parsed = readPollingUnits(csv);
    expect(parsed.kind === "ok" && parsed.problems).toEqual([
      { line: 2, reason: "coordinates" },
      { line: 3, reason: "code" },
      { line: 4, reason: "coordinates" },
      { line: 5, reason: "missing" },
    ]);
  });

  it("names the columns it couldn't find", () => {
    expect(readPollingUnits("pu_code,pu_name\n1,2\n")).toEqual({
      kind: "error",
      error: "columns",
      missing: ["ward", "lga", "state", "lat", "lng"],
    });
  });
});
