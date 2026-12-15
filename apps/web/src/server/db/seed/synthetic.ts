import type { Role } from "@meridian/core";
import { hashPassword } from "../../auth/password";
import type { Db } from "../connect";
import { lgas, pollingUnits, states, users, wards } from "../schema";
import { seedIncidentFixtures } from "./incidents";

/**
 * Synthetic geography and staff for development, tests and demos.
 * People and places are made up but sound Nigerian, so the app reads like a
 * real deployment. State codes 38 and 39 don't exist (INEC numbers states 01
 * to 37), so no code can be mistaken for a real polling unit. Never put real
 * people's data here.
 */

/** Fixed IDs so the frontend can sign in as any role via /api/dev/login?userId=... */
export const DEMO_USERS: { id: string; displayName: string; role: Role }[] = [
  { id: "00000000-0000-4000-8000-000000000001", displayName: "Folasade Adeyemi", role: "admin" },
  {
    id: "00000000-0000-4000-8000-000000000002",
    displayName: "Chinedu Okafor",
    role: "accreditation_officer",
  },
  {
    id: "00000000-0000-4000-8000-000000000003",
    displayName: "Aisha Bello",
    role: "vetted_analyst",
  },
  { id: "00000000-0000-4000-8000-000000000004", displayName: "Ifeoma Nwosu", role: "volunteer" },
  { id: "00000000-0000-4000-8000-000000000005", displayName: "Kehinde Olawale", role: "legal" },
];

/**
 * Demo credentials, documented in docs/setup.md. Never use these outside
 * development. Real accounts are created by an admin with their own secret.
 */
export const DEMO_PASSWORD = "demo-password";
export const DEMO_TOTP_SECRET = "JBSWY3DPEHPK3PXP";

export const DEMO_EMAILS: Record<Role, string> = {
  admin: "folasade.adeyemi@meridian.test",
  accreditation_officer: "chinedu.okafor@meridian.test",
  vetted_analyst: "aisha.bello@meridian.test",
  volunteer: "ifeoma.nwosu@meridian.test",
  legal: "kehinde.olawale@meridian.test",
};

/** Two made-up states; centres sit in the south-west and the north-centre. */
const STATES = [
  {
    code: "38",
    name: "Ilemoye",
    centre: { x: 3.38, y: 6.52 },
    lgas: ["Ilemoye North", "Ilemoye Central", "Ilemoye South"],
    wards: [
      ["Oja-Oba", "Isale-Odo", "Ayetoro", "Itamerin", "Oke-Ola"],
      ["Igbo-Ora Road", "Ita-Elewa", "Odo-Ese", "Isale-Oko", "Oke-Afa"],
      ["Ajegunle", "Agbede", "Ilupeju", "Orita-Mefa", "Oke-Ado"],
    ],
  },
  {
    code: "39",
    name: "Dankura",
    centre: { x: 7.49, y: 9.06 },
    lgas: ["Dankura East", "Dankura Central", "Dankura West"],
    wards: [
      ["Sabon Layi", "Tudun Fulani", "Anguwan Rimi", "Unguwar Sarki", "Kofar Gabas"],
      ["Sabon Gari", "Anguwan Dutse", "Kofar Kudu", "Tudun Jukun", "Anguwan Kaya"],
      ["Gangare", "Anguwan Mada", "Kofar Yamma", "Tudun Biri", "Anguwan Tiv"],
    ],
  },
];

/** What a polling unit sits at, the way INEC names them; one per unit in a ward. */
const FACILITIES = [
  "LGEA Primary School",
  "Town Hall",
  "Market Square",
  "Primary Health Centre",
  "Community Secondary School",
  "Open Space",
  "Civic Centre",
  "Motor Park",
  "Village Head's Compound",
  "Youth Centre",
];

/**
 * A polling unit's name from its ward and unit number, e.g.
 * "Town Hall, Ayetoro". Unique, because each ward has one of each facility.
 */
export function pollingUnitName(wardName: string, unit: number): string {
  return `${FACILITIES[(unit - 1) % FACILITIES.length]}, ${wardName}`;
}

/** Deterministic PRNG so every developer gets identical seed data. */
function rng(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 2 ** 32;
    return s / 2 ** 32;
  };
}

/** Everything for development and tests, including accounts with a public password. */
export async function seedSynthetic(db: Db) {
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

  await seedGeography(db);
  await seedIncidentFixtures(db);
}

/** The made-up states, wards and polling units. Skips states that already exist. */
export async function seedGeography(db: Db) {
  const rand = rng(42);
  const jitter = (spread: number) => (rand() - 0.5) * spread;

  for (const s of STATES) {
    const [state] = await db
      .insert(states)
      .values({ code: s.code, name: s.name })
      .onConflictDoNothing()
      .returning();
    if (!state) continue; // already seeded

    for (const [li, lgaName] of s.lgas.entries()) {
      const lgaCentre = { x: s.centre.x + jitter(0.6), y: s.centre.y + jitter(0.6) };
      const [lga] = await db
        .insert(lgas)
        .values({
          stateId: state.id,
          code: `${s.code}-${String(li + 1).padStart(2, "0")}`,
          name: lgaName,
        })
        .returning();
      if (!lga) throw new Error("lga insert failed");

      for (const [wi, wardName] of (s.wards[li] ?? []).entries()) {
        const centroid = { x: lgaCentre.x + jitter(0.08), y: lgaCentre.y + jitter(0.08) };
        const [ward] = await db
          .insert(wards)
          .values({
            lgaId: lga.id,
            code: `${lga.code}-${String(wi + 1).padStart(2, "0")}`,
            name: wardName,
            centroid,
          })
          .returning();
        if (!ward) throw new Error("ward insert failed");

        await db.insert(pollingUnits).values(
          Array.from({ length: 10 }, (_, pi) => ({
            wardId: ward.id,
            code: `${ward.code}-${String(pi + 1).padStart(3, "0")}`,
            name: pollingUnitName(wardName, pi + 1),
            location: { x: centroid.x + jitter(0.02), y: centroid.y + jitter(0.02) },
          })),
        );
      }
    }
  }
}
