import { randomUUID } from "node:crypto";
import { eq, inArray, like, notInArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { resetIncidents, testDb } from "../../../../test/helpers";
import { incidents, lgas, reviews, states, users, wards } from "../schema";
import { DEMO_REVIEWERS, seedDemoData } from "./demo";

const DEMO_IDS = Object.values(DEMO_REVIEWERS).map((r) => r.id);
const REAL_STATE = randomUUID();

describe("seedDemoData", () => {
  beforeAll(async () => {
    const db = testDb();
    // A real ward that sorts before every synthetic one.
    await db.insert(states).values({ id: REAL_STATE, code: "01", name: "Real state" });
    const [lga] = await db
      .insert(lgas)
      .values({ stateId: REAL_STATE, code: "01-01", name: "Real LGA" })
      .returning();
    await db
      .insert(wards)
      .values({ lgaId: lga!.id, code: "01-01-01", name: "Real ward", centroid: { x: 7, y: 5 } });
    await db.delete(reviews);
    await db.delete(incidents);
  });

  afterAll(async () => {
    const db = testDb();
    await db.delete(reviews);
    await db.delete(users).where(inArray(users.id, DEMO_IDS));
    await db.delete(wards).where(eq(wards.code, "01-01-01"));
    await db.delete(lgas).where(eq(lgas.code, "01-01"));
    await db.delete(states).where(eq(states.id, REAL_STATE));
    await resetIncidents();
  });

  it("adds incidents without touching real accounts or places, and can run twice", async () => {
    const db = testDb();
    const others = () =>
      db.select().from(users).where(notInArray(users.id, DEMO_IDS)).orderBy(users.id);
    const before = await others();

    await seedDemoData(db);
    await seedDemoData(db);

    expect(await others()).toEqual(before);
    const demo = await db.select().from(users).where(inArray(users.id, DEMO_IDS));
    expect(demo.map((u) => u.role).sort()).toEqual(["legal", "vetted_analyst"]);
    expect(demo.every((u) => u.disabledAt !== null)).toBe(true);

    const placed = await db
      .select({ code: wards.code })
      .from(incidents)
      .innerJoin(wards, eq(wards.id, incidents.wardId));
    expect(placed).toHaveLength(6);
    expect(placed.every((w) => w.code.startsWith("38-"))).toBe(true);
    const authors = await db.select({ by: reviews.byUserId }).from(reviews);
    expect(authors.length).toBeGreaterThan(0);
    expect(authors.every((r) => DEMO_IDS.some((id) => id === r.by))).toBe(true);
    expect(await db.select().from(wards).where(like(wards.code, "01-%"))).toHaveLength(1);
  });
});
