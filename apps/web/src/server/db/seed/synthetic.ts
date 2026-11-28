import type { Role } from "@meridian/core";
import type { Db } from "../connect";
import { lgas, pollingUnits, states, users, wards } from "../schema";

/**
 * Synthetic geography and staff for development, tests and demos.
 * Every name is obviously fake. Never put real people's data here.
 */

/** Fixed IDs so the frontend can sign in as any role via /api/dev/login?userId=... */
export const DEMO_USERS: { id: string; displayName: string; role: Role }[] = [
  { id: "00000000-0000-4000-8000-000000000001", displayName: "Demo Admin", role: "admin" },
  {
    id: "00000000-0000-4000-8000-000000000002",
    displayName: "Demo Accreditation Officer",
    role: "accreditation_officer",
  },
  {
    id: "00000000-0000-4000-8000-000000000003",
    displayName: "Demo Vetted Analyst",
    role: "vetted_analyst",
  },
  { id: "00000000-0000-4000-8000-000000000004", displayName: "Demo Volunteer", role: "volunteer" },
  { id: "00000000-0000-4000-8000-000000000005", displayName: "Demo Legal Officer", role: "legal" },
];

const STATES = [
  { code: "DS-ALPHA", name: "Demo State Alpha", centre: { x: 3.38, y: 6.52 } },
  { code: "DS-BETA", name: "Demo State Beta", centre: { x: 7.49, y: 9.06 } },
];

/** Deterministic PRNG so every developer gets identical seed data. */
function rng(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 2 ** 32;
    return s / 2 ** 32;
  };
}

export async function seedSynthetic(db: Db) {
  const rand = rng(42);
  const jitter = (spread: number) => (rand() - 0.5) * spread;

  await db.insert(users).values(DEMO_USERS).onConflictDoNothing();

  for (const [si, s] of STATES.entries()) {
    const [state] = await db
      .insert(states)
      .values({ code: s.code, name: s.name })
      .onConflictDoNothing()
      .returning();
    if (!state) continue; // already seeded

    for (let li = 1; li <= 3; li++) {
      const lgaCentre = { x: s.centre.x + jitter(0.6), y: s.centre.y + jitter(0.6) };
      const [lga] = await db
        .insert(lgas)
        .values({
          stateId: state.id,
          code: `${s.code}-L${li}`,
          name: `Demo LGA ${String.fromCharCode(65 + si)}${li}`,
        })
        .returning();
      if (!lga) throw new Error("lga insert failed");

      for (let wi = 1; wi <= 5; wi++) {
        const centroid = { x: lgaCentre.x + jitter(0.08), y: lgaCentre.y + jitter(0.08) };
        const [ward] = await db
          .insert(wards)
          .values({
            lgaId: lga.id,
            code: `${lga.code}-W${String(wi).padStart(2, "0")}`,
            name: `Demo Ward ${wi}`,
            centroid,
          })
          .returning();
        if (!ward) throw new Error("ward insert failed");

        await db.insert(pollingUnits).values(
          Array.from({ length: 10 }, (_, pi) => ({
            wardId: ward.id,
            code: `${ward.code}-PU${String(pi + 1).padStart(3, "0")}`,
            name: `Demo Polling Unit ${pi + 1}`,
            location: { x: centroid.x + jitter(0.02), y: centroid.y + jitter(0.02) },
          })),
        );
      }
    }
  }
}
