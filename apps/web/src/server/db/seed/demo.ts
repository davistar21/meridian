import { eq } from "drizzle-orm";
import { generateStaffCredentials } from "../../auth/credentials";
import { hashPassword } from "../../auth/password";
import type { Db } from "../connect";
import { users } from "../schema";
import { seedIncidentFixtures } from "./incidents";
import { seedGeography } from "./synthetic";

/**
 * Authors of the sample reviews on a deployed site. Not the accounts in
 * DEMO_USERS: those have a public password and must never reach a real site.
 */
export const DEMO_REVIEWERS = {
  vetted_analyst: {
    id: "00000000-0000-4000-8000-0000000000a1",
    email: "sample-analyst@meridian.test",
    displayName: "Sample analyst (demo)",
  },
  legal: {
    id: "00000000-0000-4000-8000-0000000000a2",
    email: "sample-legal@meridian.test",
    displayName: "Sample legal officer (demo)",
  },
} as const;

/**
 * Made-up places and incidents for showing a deployed site. Safe beside real
 * data: it creates no account anyone can sign in to, and changes no existing
 * account or real place. Running it twice changes nothing.
 */
export async function seedDemoData(db: Db): Promise<void> {
  for (const role of ["vetted_analyst", "legal"] as const) {
    const reviewer = DEMO_REVIEWERS[role];
    // Never shown or kept, so nobody can sign in; the account is disabled as well.
    const unused = generateStaffCredentials(reviewer.email);
    await db
      .insert(users)
      .values({
        ...reviewer,
        role,
        passwordHash: await hashPassword(unused.password),
        totpSecret: unused.totpSecret,
        disabledAt: new Date(),
      })
      .onConflictDoNothing({ target: users.id });
    const [row] = await db
      .select({ disabledAt: users.disabledAt })
      .from(users)
      .where(eq(users.id, reviewer.id));
    if (!row?.disabledAt) throw new Error(`${reviewer.displayName} must stay disabled`);
  }
  await seedGeography(db);
  await seedIncidentFixtures(db, {
    analystId: DEMO_REVIEWERS.vetted_analyst.id,
    legalId: DEMO_REVIEWERS.legal.id,
  });
}
