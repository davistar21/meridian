import { DEMO_USERS } from "../src/server/db/seed/synthetic";
import { resetIncidentFixtures } from "../src/server/db/seed/incidents";
import { createDb } from "../src/server/db/connect";
import { TEST_DATABASE_URL } from "./env";
import type { Role } from "@meridian/core";

let shared: ReturnType<typeof createDb> | undefined;

/** A connection to the seeded test database. */
export function testDb() {
  shared ??= createDb(TEST_DATABASE_URL, { max: 2 });
  return shared.db;
}

/** Build a Request as a seeded staff member with the given role (or signed out). */
export function requestAs(role: Role | null, url: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers);
  if (role) {
    const user = DEMO_USERS.find((u) => u.role === role);
    if (!user) throw new Error(`no demo user with role ${role}`);
    headers.set("cookie", `meridian_dev_user=${user.id}`);
  }
  return new Request(new URL(url, "http://localhost"), { ...init, headers });
}

/** Route handlers take a second "segment" argument with params. */
export const noParams = { params: Promise.resolve({}) };

/** Restore the six seeded incidents after a test mutates reviews or status. */
export async function resetIncidents() {
  await resetIncidentFixtures(testDb());
}
