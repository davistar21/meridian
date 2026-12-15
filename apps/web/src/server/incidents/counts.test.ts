import { describe, expect, it } from "vitest";
import { incidentCounts, type IncidentReportIdentity } from "./counts";

const report = (
  pseudonymHash: string,
  deviceThumbprint = `device-${pseudonymHash}`,
  duress = false,
): IncidentReportIdentity => ({ status: "analysed", pseudonymHash, deviceThumbprint, duress });

describe("incidentCounts", () => {
  it("returns zero counts for no reports", () => {
    expect(incidentCounts([])).toEqual({
      witnessCount: 0,
      multiWitness: false,
      collusionFlag: false,
      duress: false,
      reportCount: 0,
    });
  });

  it("counts distinct pseudonyms, not reports", () => {
    const counts = incidentCounts([report("p1"), report("p1"), report("p2")]);
    expect(counts.witnessCount).toBe(2);
    expect(counts.reportCount).toBe(3);
    expect(counts.multiWitness).toBe(false);
  });

  it("sets multiWitness at three distinct pseudonyms", () => {
    expect(incidentCounts([report("p1"), report("p2")]).multiWitness).toBe(false);
    expect(incidentCounts([report("p1"), report("p2"), report("p3")]).multiWitness).toBe(true);
  });

  it("flags one device thumbprint under two pseudonyms", () => {
    const counts = incidentCounts([report("p1", "device-shared"), report("p2", "device-shared")]);
    expect(counts.collusionFlag).toBe(true);
    expect(counts.witnessCount).toBe(2);
  });

  it("does not flag repeated reports from the same pseudonym and device", () => {
    const counts = incidentCounts([report("p1", "device-shared"), report("p1", "device-shared")]);
    expect(counts.collusionFlag).toBe(false);
  });

  it("raises duress when any report has it", () => {
    expect(incidentCounts([report("p1"), report("p2", undefined, true)]).duress).toBe(true);
  });

  it("ignores rejected reports in every count", () => {
    const rejected = { ...report("p2", "device-p1", true), status: "rejected" as const };
    expect(incidentCounts([report("p1"), rejected])).toEqual({
      witnessCount: 1,
      multiWitness: false,
      collusionFlag: false,
      duress: false,
      reportCount: 1,
    });
    expect(incidentCounts([rejected]).witnessCount).toBe(0);
  });
});
