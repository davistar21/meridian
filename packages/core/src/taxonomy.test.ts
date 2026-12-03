import { describe, expect, it } from "vitest";
import { IncidentType } from "./enums";
import { INCIDENT_CLAUSES, INEC_GUIDELINES_2026, clauseFor } from "./taxonomy";

describe("INEC clause mapping", () => {
  it("covers every incident type exactly once", () => {
    expect(Object.keys(INCIDENT_CLAUSES).sort()).toEqual([...IncidentType.options].sort());
  });

  it("cites a clause and title for every specific incident type", () => {
    for (const type of IncidentType.options) {
      if (type === "other") continue;
      const entry = INCIDENT_CLAUSES[type];
      expect(entry.clause).not.toBeNull();
      expect(Number.isInteger(entry.clause)).toBe(true);
      expect(entry.clauseTitle).not.toBeNull();
      expect(entry.summary.length).toBeGreaterThan(20);
    }
  });

  it("marks 'other' as having no specific clause", () => {
    expect(INCIDENT_CLAUSES.other.clause).toBeNull();
    expect(INCIDENT_CLAUSES.other.clauseTitle).toBeNull();
  });

  it("cites the source as published by INEC and never as gazetted", () => {
    expect(INEC_GUIDELINES_2026.citation).toContain("published by INEC");
    const all = JSON.stringify({ INEC_GUIDELINES_2026, INCIDENT_CLAUSES }).toLowerCase();
    expect(all).not.toContain("gazetted");
    expect(INEC_GUIDELINES_2026.sha256).toMatch(/^[0-9a-f]{64}$/);
  });

  it("exposes the mapping by incident type", () => {
    expect(clauseFor("over_voting").clause).toBe(43);
    expect(clauseFor("declaration_under_duress").clause).toBe(103);
  });
});
