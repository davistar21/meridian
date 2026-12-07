import { IncidentDetail, ListIncidentsResponse, SubmitReviewResponse } from "@meridian/core";
import { beforeEach, describe, expect, it } from "vitest";
import { getIncident, listIncidents, resetIncidentMocks, submitReview } from "./incidents";

beforeEach(resetIncidentMocks);

describe("incident mocks", () => {
  it("match the v0.4 contracts", () => {
    const list = ListIncidentsResponse.parse(listIncidents());
    for (const i of list.items) IncidentDetail.parse(getIncident(i.id));
  });

  it("put duress first, then more witnesses", () => {
    const [first, second] = listIncidents().items;
    expect(first?.duress).toBe(true);
    expect(second?.witnessCount).toBeGreaterThanOrEqual(listIncidents().items[2]!.witnessCount);
  });

  it("filter by review state", () => {
    const needs = listIncidents({ review: "needs_review" }).items;
    expect(needs.every((i) => i.latestReview === null)).toBe(true);
    expect(listIncidents({ review: "record" }).items).toHaveLength(1);
  });

  it("record a review and take the incident out of the queue", () => {
    const target = listIncidents({ review: "needs_review" }).items[0]!;
    const res = SubmitReviewResponse.parse(
      submitReview(target.id, {
        credible: true,
        correctedType: "ballot_snatching",
        outcome: "escalate",
        escalatedTo: "Situation room lead",
      }),
    );
    expect(res.incident.type).toBe("ballot_snatching");
    expect(res.incident.decisions).toHaveLength(1);
    expect(listIncidents({ review: "needs_review" }).items.map((i) => i.id)).not.toContain(
      target.id,
    );
  });

  it("refuse a correction to the same type", () => {
    const target = listIncidents().items[0]!;
    expect(() =>
      submitReview(target.id, { credible: true, correctedType: target.type, outcome: "record" }),
    ).toThrow(/same/);
  });
});
