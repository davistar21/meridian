import { b64urlEncode, sealIdentity } from "@meridian/core";
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { enrolmentCodes, enrolmentRequests, enrolmentSessions } from "../db/schema";
import { testDb } from "../../../test/helpers";
import {
  makeCustodians,
  registerCustodians,
  seededWardIds,
  uniqueElectionDate,
} from "../../../test/trust";
import { hashEnrolmentCode } from "./service";
import {
  CODE_STEP_MS,
  JOIN_PASS_MS,
  closeSession,
  codeMatches,
  createRequest,
  createSession,
  decideRequest,
  getSession,
  joinSession,
  registerObserversBatch,
  requestStatus,
  sessionCode,
} from "./sessions";

const OFFICER = "00000000-0000-4000-8000-000000000002";
let wardId: string;
let custodians: Awaited<ReturnType<typeof registerCustodians>>;

beforeAll(async () => {
  [wardId] = await seededWardIds();
  custodians = await registerCustodians(await makeCustodians());
}, 60_000);

async function sealed(name: string) {
  const escrow = await sealIdentity({ fullName: name, phone: "08030000000" }, custodians);
  return { ...escrow, schemeVersion: 1 as const };
}

async function openSession(cap = 3, now = Date.now()) {
  const summary = await createSession(
    testDb(),
    { wardId, electionDate: uniqueElectionDate(), cap, minutes: 60 },
    OFFICER,
    now,
  );
  const [row] = await testDb()
    .select()
    .from(enrolmentSessions)
    .where(eq(enrolmentSessions.id, summary.id));
  return { summary, secret: row!.secret };
}

async function join(handle: string, secret: string, now = Date.now()) {
  const code = sessionCode(secret, Math.floor(now / CODE_STEP_MS));
  return joinSession(testDb(), { handle, code }, now);
}

describe("rotating session code", () => {
  it("accepts this minute's and last minute's code, not older", () => {
    const secret = b64urlEncode(crypto.getRandomValues(new Uint8Array(32)));
    const now = 1_800_000_000_000;
    const step = Math.floor(now / CODE_STEP_MS);
    expect(sessionCode(secret, step)).toMatch(/^[0-9A-Z]{3}-[0-9A-Z]{3}$/);
    expect(codeMatches(secret, sessionCode(secret, step), now)).toBe(true);
    expect(codeMatches(secret, sessionCode(secret, step - 1).toLowerCase(), now)).toBe(true);
    expect(codeMatches(secret, sessionCode(secret, step - 2), now)).toBe(false);
  });
});

describe("group enrolment session", () => {
  it("joins, queues by match number, and hands a code only after approval", async () => {
    const { summary, secret } = await openSession();
    const joined = await join(summary.handle, secret);
    expect(joined.custodianKeys).toHaveLength(3);
    expect(joined.wardName).toBe(summary.wardName);

    const req = await createRequest(testDb(), {
      joinPass: joined.joinPass,
      escrow: await sealed("Ngozi Eze"),
    });
    expect(req.matchCode).toMatch(/^\d{4}$/);

    // Pending: no code yet.
    expect(await requestStatus(testDb(), req.requestId, req.token)).toEqual({
      status: "pending",
      ticket: null,
    });
    // The officer's queue shows the match number, never a name.
    const detail = await getSession(testDb(), summary.id);
    expect(detail.code).toMatch(/^[0-9A-Z]{3}-[0-9A-Z]{3}$/);
    expect(detail.requests).toEqual([
      expect.objectContaining({ id: req.requestId, matchCode: req.matchCode, status: "pending" }),
    ]);
    expect(JSON.stringify(detail)).not.toContain("Ngozi");

    await decideRequest(testDb(), req.requestId, true, OFFICER);
    await expect(decideRequest(testDb(), req.requestId, false, OFFICER)).rejects.toMatchObject({
      code: "conflict",
    });

    const status = await requestStatus(testDb(), req.requestId, req.token);
    expect(status.status).toBe("delivered");
    expect(status.ticket?.issuerKeyId).toBeTruthy();
    const [code] = await testDb()
      .select()
      .from(enrolmentCodes)
      .where(eq(enrolmentCodes.codeHash, await hashEnrolmentCode(status.ticket!.code)));
    expect(code).toMatchObject({ wardId, electionDate: summary.electionDate });
  });

  it("refuses the wrong token, a stale code, an expired pass and a closed session", async () => {
    const now = Date.now();
    const { summary, secret } = await openSession(3, now);

    const stale = sessionCode(secret, Math.floor(now / CODE_STEP_MS) - 2);
    await expect(
      joinSession(testDb(), { handle: summary.handle, code: stale }, now),
    ).rejects.toMatchObject({ code: "bad_request" });

    const joined = await join(summary.handle, secret, now);
    await expect(
      createRequest(
        testDb(),
        { joinPass: joined.joinPass, escrow: await sealed("Late") },
        now + JOIN_PASS_MS + 1,
      ),
    ).rejects.toMatchObject({ code: "bad_request" });
    const tampered = joined.joinPass.replace(/\.(\d+)\./, (_, exp) => `.${Number(exp) + 60_000}.`);
    await expect(
      createRequest(testDb(), { joinPass: tampered, escrow: await sealed("Forged") }, now),
    ).rejects.toMatchObject({ code: "bad_request" });

    const req = await createRequest(
      testDb(),
      { joinPass: joined.joinPass, escrow: await sealed("Bola") },
      now,
    );
    await expect(requestStatus(testDb(), req.requestId, "wrong-token")).rejects.toMatchObject({
      code: "not_found",
    });

    await closeSession(testDb(), summary.id);
    await expect(join(summary.handle, secret)).rejects.toMatchObject({ code: "conflict" });
    // Closing stops joins, not decisions already in the queue.
    await decideRequest(testDb(), req.requestId, false, OFFICER);
    expect((await requestStatus(testDb(), req.requestId, req.token)).status).toBe("rejected");
  });

  it("never goes over the cap; a rejection frees a place", async () => {
    const { summary, secret } = await openSession(2);
    const { joinPass } = await join(summary.handle, secret);
    const results = await Promise.allSettled(
      ["Ada", "Bayo", "Chika", "Dayo"].map(async (n) =>
        createRequest(testDb(), { joinPass, escrow: await sealed(n) }),
      ),
    );
    const ok = results.filter((r) => r.status === "fulfilled");
    expect(ok).toHaveLength(2);
    expect(results.filter((r) => r.status === "rejected")).toHaveLength(2);

    const first = (ok[0] as PromiseFulfilledResult<{ requestId: string }>).value;
    await decideRequest(testDb(), first.requestId, false, OFFICER);
    await createRequest(testDb(), { joinPass, escrow: await sealed("Emeka") });
    const rows = await testDb()
      .select()
      .from(enrolmentRequests)
      .where(eq(enrolmentRequests.sessionId, summary.id));
    expect(rows.filter((r) => r.status !== "rejected")).toHaveLength(2);
    expect(new Set(rows.map((r) => r.matchCode)).size).toBe(rows.length);
  });

  it("throttles wrong codes per session", async () => {
    const { summary, secret } = await openSession();
    for (let i = 0; i < 30; i++) {
      await joinSession(testDb(), { handle: summary.handle, code: "000-000" }).catch(() => {});
    }
    await expect(join(summary.handle, secret)).rejects.toMatchObject({ code: "rate_limited" });
  });
});

describe("roster import", () => {
  it("registers sealed identities in order", async () => {
    const escrows = await Promise.all(["Uche", "Tolu", "Kemi"].map(sealed));
    const { escrowIds } = await registerObserversBatch(testDb(), escrows);
    expect(escrowIds).toHaveLength(3);
    expect(new Set(escrowIds).size).toBe(3);
  });

  it("registers nothing if one record is sealed to the wrong keys", async () => {
    const good = await sealed("Uche");
    const bad = { ...good, shares: good.shares.map((s) => ({ ...s, custodianKeyId: "old" })) };
    await expect(registerObserversBatch(testDb(), [good, bad])).rejects.toMatchObject({
      code: "bad_request",
    });
  });
});
