import type { IncidentSummary } from "@meridian/core";
import { describe, expect, it } from "vitest";
import { groupByPlace, project } from "./groups";

const PLACE = "00000000-0000-4000-8000-0000000000c1";

const base = {
  status: "open",
  typeConfirmed: false,
  wardId: "00000000-0000-4000-8000-0000000000a3",
  multiWitness: false,
  collusionFlag: false,
  reportCount: 1,
  firstReportAt: "2027-01-16T09:00:00.000Z",
  lastReportAt: "2027-01-16T09:00:00.000Z",
} as const;

const inc = (id: string, placeId: string | null, extra: Partial<IncidentSummary> = {}) =>
  ({
    ...base,
    id,
    type: "vote_buying",
    location: {
      precision: "exact",
      wardId: base.wardId,
      point: { lat: 6.5, lng: 3.3 },
      accuracyM: 5,
    },
    witnessCount: 1,
    duress: false,
    latestReview: null,
    ...(placeId
      ? {
          place: { id: placeId, kind: "polling_unit", code: "PU", name: "PU", wardId: base.wardId },
        }
      : {}),
    ...extra,
  }) as IncidentSummary;

describe("groupByPlace", () => {
  it("adds witnesses per place and lets the worst status win", () => {
    const groups = groupByPlace([
      inc("00000000-0000-4000-8000-000000000001", PLACE),
      inc("00000000-0000-4000-8000-000000000002", PLACE, {
        duress: true,
        witnessCount: 3,
      }),
      inc("00000000-0000-4000-8000-000000000003", null),
    ]);
    expect(groups).toHaveLength(2);
    expect(groups[0]).toMatchObject({ witnesses: 4, severity: "duress" });
    expect(groups[0]?.incidents).toHaveLength(2);
  });

  it("projects into a box around zero", () => {
    const groups = groupByPlace([
      inc("00000000-0000-4000-8000-000000000001", null),
      inc("00000000-0000-4000-8000-000000000002", null, {
        location: { precision: "ward", wardId: base.wardId, centroid: { lat: 6.6, lng: 3.4 } },
      }),
    ]);
    const xs = [...project(groups).values()].map((p) => p.x);
    expect(Math.min(...xs)).toBeCloseTo(-Math.max(...xs));
  });
});
