import type { Role } from "@meridian/core";
import { hashPassword } from "../../auth/password";
import type { Db } from "../connect";
import { lgas, pollingUnits, states, users, wards } from "../schema";
import { seedIncidentFixtures } from "./incidents";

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

/**
 * Demo credentials, documented in docs/setup.md. Never use these outside
 * development. Real accounts are created by an admin with their own secret.
 */
export const DEMO_PASSWORD = "demo-password";
export const DEMO_TOTP_SECRET = "JBSWY3DPEHPK3PXP";

export const DEMO_EMAILS: Record<Role, string> = {
  admin: "admin@demo.meridian",
  accreditation_officer: "officer@demo.meridian",
  vetted_analyst: "analyst@demo.meridian",
  volunteer: "volunteer@demo.meridian",
  legal: "legal@demo.meridian",
};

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

  const passwordHash = await hashPassword(DEMO_PASSWORD);
  for (const user of DEMO_USERS) {
    await db
      .insert(users)
      .values({
        ...user,
        email: DEMO_EMAILS[user.role],
        passwordHash,
        totpSecret: DEMO_TOTP_SECRET,
      })
      .onConflictDoUpdate({
        target: users.id,
        set: {
          email: DEMO_EMAILS[user.role],
          displayName: user.displayName,
          role: user.role,
          passwordHash,
          totpSecret: DEMO_TOTP_SECRET,
          disabledAt: null,
        },
      });
  }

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

  await seedIncidentFixtures(db);
}
