import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { testDb } from "../../../test/helpers";
import { sessions, users } from "../db/schema";
import { DEMO_USERS } from "../db/seed/synthetic";
import {
  SESSION_ABSOLUTE_SECONDS,
  SESSION_IDLE_SECONDS,
  createSession,
  deleteSession,
  hashSessionToken,
  readSession,
} from "./session";

const ANALYST = DEMO_USERS.find((u) => u.role === "vetted_analyst");
if (!ANALYST) throw new Error("missing demo analyst");

const NOW = new Date("2026-12-01T08:00:00Z");
const at = (seconds: number) => new Date(NOW.getTime() + seconds * 1000);

describe("staff sessions", () => {
  it("resolves a fresh token", async () => {
    const issued = await createSession(testDb(), ANALYST.id, NOW);
    const session = await readSession(testDb(), issued.token, NOW);
    expect(session).toMatchObject({ userId: ANALYST.id, role: "vetted_analyst" });
  });

  it("expires after one idle hour", async () => {
    const issued = await createSession(testDb(), ANALYST.id, NOW);
    expect(await readSession(testDb(), issued.token, at(SESSION_IDLE_SECONDS + 1))).toBeNull();
  });

  it("slides the idle window forward while the session is used", async () => {
    const issued = await createSession(testDb(), ANALYST.id, NOW);
    expect(await readSession(testDb(), issued.token, at(2 * 60))).not.toBeNull();
    expect(await readSession(testDb(), issued.token, at(47 * 60))).not.toBeNull();
    expect(await readSession(testDb(), issued.token, at(108 * 60))).toBeNull();
  });

  it("expires at 12 hours regardless of activity", async () => {
    const issued = await createSession(testDb(), ANALYST.id, NOW);
    await testDb()
      .update(sessions)
      .set({ lastSeenAt: at(SESSION_ABSOLUTE_SECONDS - 60) })
      .where(eq(sessions.tokenHash, hashSessionToken(issued.token)));
    expect(await readSession(testDb(), issued.token, at(SESSION_ABSOLUTE_SECONDS + 1))).toBeNull();
  });

  it("deletes the row when it expires", async () => {
    const issued = await createSession(testDb(), ANALYST.id, NOW);
    await readSession(testDb(), issued.token, at(SESSION_IDLE_SECONDS + 1));
    const [row] = await testDb()
      .select()
      .from(sessions)
      .where(eq(sessions.tokenHash, hashSessionToken(issued.token)));
    expect(row).toBeUndefined();
  });

  it("revokes the session when the user is disabled", async () => {
    const issued = await createSession(testDb(), ANALYST.id, NOW);
    try {
      await testDb().update(users).set({ disabledAt: new Date() }).where(eq(users.id, ANALYST.id));
      expect(await readSession(testDb(), issued.token, NOW)).toBeNull();
    } finally {
      await testDb().update(users).set({ disabledAt: null }).where(eq(users.id, ANALYST.id));
    }
  });

  it("deletes a token on logout", async () => {
    const issued = await createSession(testDb(), ANALYST.id, NOW);
    await deleteSession(testDb(), issued.token);
    expect(await readSession(testDb(), issued.token, NOW)).toBeNull();
  });
});
