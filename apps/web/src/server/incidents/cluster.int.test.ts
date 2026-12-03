import { randomBytes, randomUUID } from "node:crypto";
import { IncidentReportSnapshot } from "@meridian/core";
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { testDb } from "../../../test/helpers";
import { incidentReports, incidents, lgas, wards } from "@/server/db/schema";
import { assignReportToIncident } from "./cluster";

let wardA = "";
let wardB = "";
let wardC = "";

function report(overrides: Partial<IncidentReportSnapshot> = {}): IncidentReportSnapshot {
  return IncidentReportSnapshot.parse({
    reportId: randomUUID(),
    status: "analysed",
    captureType: "photo",
    capturedAt: "2027-01-16T09:00:00Z",
    wardId: wardA,
    location: { point: { lat: 6.5, lng: 3.4 }, accuracyM: 5 },
    observerType: "vote_buying",
    liveness: null,
    classifier: {
      provider: "mock",
      type: "vote_buying",
      confidence: 0.9,
      reason: "test classifier",
    },
    duress: false,
    pseudonymHash: randomBytes(32).toString("hex"),
    deviceThumbprint: randomUUID(),
    mediaBlobKey: null,
    ...overrides,
  });
}

async function cleanWards() {
  const ids = [wardA, wardB, wardC];
  await testDb().delete(incidents).where(inArray(incidents.wardId, ids));
}

describe("assignReportToIncident", () => {
  beforeAll(async () => {
    const [lga] = await testDb().select({ id: lgas.id }).from(lgas).limit(1);
    if (!lga) throw new Error("seed geography before clustering tests");

    const prefix = randomUUID();
    const inserted = await testDb()
      .insert(wards)
      .values([
        {
          lgaId: lga.id,
          code: `TEST-${prefix}-A`,
          name: "Clustering Test Ward A",
          centroid: { x: 3.4, y: 6.5 },
        },
        {
          lgaId: lga.id,
          code: `TEST-${prefix}-B`,
          name: "Clustering Test Ward B",
          centroid: { x: 3.405, y: 6.5 },
        },
        {
          lgaId: lga.id,
          code: `TEST-${prefix}-C`,
          name: "Clustering Test Ward C",
          centroid: { x: 3.5, y: 6.5 },
        },
      ])
      .returning({ id: wards.id });
    const [a, b, c] = inserted;
    if (!a || !b || !c) throw new Error("test ward insert failed");
    wardA = a.id;
    wardB = b.id;
    wardC = c.id;
  });

  beforeEach(cleanWards);

  afterAll(async () => {
    await cleanWards();
    const ids = [wardA, wardB, wardC];
    await testDb().delete(wards).where(inArray(wards.id, ids));
  });

  it("opens a new incident from a report and uses the classifier type", async () => {
    const result = await assignReportToIncident(testDb(), report());
    expect(result.createdIncident).toBe(true);

    const [incident] = await testDb()
      .select({
        status: incidents.status,
        type: incidents.type,
        typeConfirmed: incidents.typeConfirmed,
        wardId: incidents.wardId,
        point: incidents.point,
      })
      .from(incidents)
      .where(eq(incidents.id, result.incidentId))
      .limit(1);
    expect(incident).toMatchObject({
      status: "open",
      type: "vote_buying",
      typeConfirmed: false,
      wardId: wardA,
    });
    expect(incident?.point).toEqual({ x: 3.4, y: 6.5 });
  });

  it("attaches a same-ward report within 20 minutes even if it is over 2 km away", async () => {
    const first = await assignReportToIncident(testDb(), report());
    const second = await assignReportToIncident(
      testDb(),
      report({
        capturedAt: "2027-01-16T09:20:00Z",
        location: { point: { lat: 6.5, lng: 3.5 }, accuracyM: 5 },
      }),
    );

    expect(second.createdIncident).toBe(false);
    expect(second.incidentId).toBe(first.incidentId);
  });

  it("attaches a nearby report from another ward within 20 minutes", async () => {
    const first = await assignReportToIncident(testDb(), report());
    const second = await assignReportToIncident(
      testDb(),
      report({
        wardId: wardB,
        capturedAt: "2027-01-16T09:10:00Z",
        location: { point: { lat: 6.5, lng: 3.405 }, accuracyM: 5 },
      }),
    );

    expect(second.createdIncident).toBe(false);
    expect(second.incidentId).toBe(first.incidentId);
  });

  it("starts a new incident after the 20-minute window", async () => {
    const first = await assignReportToIncident(testDb(), report());
    const second = await assignReportToIncident(
      testDb(),
      report({ capturedAt: "2027-01-16T09:20:01Z" }),
    );

    expect(second.createdIncident).toBe(true);
    expect(second.incidentId).not.toBe(first.incidentId);
  });

  it("starts a new incident for a far report in another ward", async () => {
    const first = await assignReportToIncident(testDb(), report());
    const second = await assignReportToIncident(
      testDb(),
      report({
        wardId: wardC,
        capturedAt: "2027-01-16T09:10:00Z",
        location: { point: { lat: 6.5, lng: 3.5 }, accuracyM: 5 },
      }),
    );

    expect(second.createdIncident).toBe(true);
    expect(second.incidentId).not.toBe(first.incidentId);
  });

  it("does not reopen a dismissed incident", async () => {
    const first = await assignReportToIncident(testDb(), report());
    await testDb()
      .update(incidents)
      .set({ status: "dismissed" })
      .where(eq(incidents.id, first.incidentId));

    const second = await assignReportToIncident(
      testDb(),
      report({ capturedAt: "2027-01-16T09:10:00Z" }),
    );

    expect(second.createdIncident).toBe(true);
    expect(second.incidentId).not.toBe(first.incidentId);
  });

  it("is idempotent for a retried report", async () => {
    const retried = report();
    const first = await assignReportToIncident(testDb(), retried);
    const second = await assignReportToIncident(testDb(), retried);

    expect(second).toEqual({ incidentId: first.incidentId, createdIncident: false });
    const rows = await testDb()
      .select({ reportId: incidentReports.reportId })
      .from(incidentReports)
      .where(eq(incidentReports.incidentId, first.incidentId));
    expect(rows).toHaveLength(1);
  });
});
