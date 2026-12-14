import { eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { testDb } from "../../../test/helpers";
import { custodyLog } from "../db/schema";
import { recordStaffChange } from "../auth/audit";
import { recordIncidentAccess } from "../incidents/audit";
import { recordAccess, verifyCustodyLog } from "./service";

const ACTOR = "00000000-0000-4000-8000-000000000003";

/** Drizzle wraps the database error; the trigger's message is on `cause`. */
async function expectRefused(query: PromiseLike<unknown>) {
  const err: unknown = await Promise.resolve(query).then(
    () => null,
    (e: unknown) => e,
  );
  expect(String((err as { cause?: unknown } | null)?.cause)).toMatch(/custody_log is append-only/);
}

/** Run `fn` in a transaction that is always rolled back, so tampering never leaks to other tests. */
async function inRolledBackTx(fn: Parameters<ReturnType<typeof testDb>["transaction"]>[0]) {
  const rollback = new Error("rollback");
  await testDb()
    .transaction(async (tx) => {
      await fn(tx);
      throw rollback;
    })
    .catch((err: unknown) => {
      if (err !== rollback) throw err;
    });
}

async function appendThree(tag: string) {
  for (const n of [1, 2, 3]) {
    await recordAccess(testDb(), {
      actorUserId: ACTOR,
      action: "view_incident_location",
      subject: { incidentId: `${tag}-${n}` },
    });
  }
  return (
    testDb()
      .select()
      .from(custodyLog)
      .where(sql`${custodyLog.subject}->>'incidentId' like ${`${tag}-%`}`)
      // Without an order, Postgres may return the rows in any order and the chain check flakes.
      .orderBy(custodyLog.seq)
  );
}

describe("custody log", () => {
  it("appends linked entries and verifies", async () => {
    const rows = await appendThree(crypto.randomUUID());
    expect(rows).toHaveLength(3);
    expect(rows[1]?.prevHash).toBe(rows[0]?.hash);
    expect(rows[2]?.prevHash).toBe(rows[1]?.hash);
    expect(await verifyCustodyLog(testDb())).toMatchObject({ ok: true });
  });

  it("refuses UPDATE, DELETE and TRUNCATE", async () => {
    const [row] = await appendThree(crypto.randomUUID());
    const db = testDb();
    await expectRefused(
      db.update(custodyLog).set({ action: "unseal" }).where(eq(custodyLog.seq, row!.seq)),
    );
    await expectRefused(db.delete(custodyLog).where(eq(custodyLog.seq, row!.seq)));
    await expectRefused(db.execute(sql`TRUNCATE custody_log`));
  });

  it("names the row whose content was changed behind the trigger's back", async () => {
    const [, middle] = await appendThree(crypto.randomUUID());
    await inRolledBackTx(async (tx) => {
      await tx.execute(sql`ALTER TABLE custody_log DISABLE TRIGGER custody_log_no_update_delete`);
      await tx
        .update(custodyLog)
        .set({ subject: { incidentId: "someone-else" } })
        .where(eq(custodyLog.seq, middle!.seq));
      expect(await verifyCustodyLog(tx)).toEqual({
        ok: false,
        failedSeq: middle!.seq,
        reason: "hash_mismatch",
      });
    });
  });

  it("names the row after a deleted one", async () => {
    const [, middle, last] = await appendThree(crypto.randomUUID());
    await inRolledBackTx(async (tx) => {
      await tx.execute(sql`ALTER TABLE custody_log DISABLE TRIGGER custody_log_no_update_delete`);
      await tx.delete(custodyLog).where(eq(custodyLog.seq, middle!.seq));
      expect(await verifyCustodyLog(tx)).toEqual({
        ok: false,
        failedSeq: last!.seq,
        reason: "broken_link",
      });
    });
    expect(await verifyCustodyLog(testDb())).toMatchObject({ ok: true });
  });

  it("keeps one unbroken chain under concurrent appends", async () => {
    const tag = crypto.randomUUID();
    await Promise.all(
      Array.from({ length: 20 }, (_, n) =>
        recordAccess(testDb(), {
          actorUserId: null,
          action: "view_incident_media",
          subject: { incidentId: `${tag}-${n}` },
        }),
      ),
    );
    expect(await verifyCustodyLog(testDb())).toMatchObject({ ok: true });
  });

  it("records incident views from the incidents seam", async () => {
    const incidentId = crypto.randomUUID();
    await recordIncidentAccess({
      actorUserId: ACTOR,
      action: "view_incident_media",
      subject: { incidentId, reportId: "r-1" },
    });
    const [row] = await testDb()
      .select()
      .from(custodyLog)
      .where(sql`${custodyLog.subject}->>'incidentId' = ${incidentId}`);
    expect(row).toMatchObject({
      actorUserId: ACTOR,
      action: "view_incident_media",
      subject: { incidentId, reportId: "r-1" },
    });
  });

  it("records staff changes from the auth seam, with no names or emails", async () => {
    const targetUserId = crypto.randomUUID();
    await recordStaffChange({
      actorUserId: ACTOR,
      targetUserId,
      action: "update_user",
      before: { role: "volunteer", disabled: false },
      after: { role: "vetted_analyst", disabled: false },
    });
    const [row] = await testDb()
      .select()
      .from(custodyLog)
      .where(sql`${custodyLog.subject}->>'targetUserId' = ${targetUserId}`);
    expect(row?.subject).toEqual({
      targetUserId,
      beforeRole: "volunteer",
      beforeDisabled: false,
      afterRole: "vetted_analyst",
      afterDisabled: false,
    });
    expect(await verifyCustodyLog(testDb())).toMatchObject({ ok: true });
  });
});
