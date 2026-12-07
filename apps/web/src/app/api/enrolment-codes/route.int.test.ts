import { CreateEnrolmentCodeResponse } from "@meridian/core";
import { and, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { enrolmentCodes, issuerKeys } from "@/server/db/schema";
import { hashEnrolmentCode } from "@/server/trust/service";
import { noParams, testDb } from "../../../../test/helpers";
import {
  insertTestEscrow,
  jsonRequest,
  seededWardIds,
  uniqueElectionDate,
} from "../../../../test/trust";
import { POST } from "./route";

let wardA: string;
let wardB: string;
beforeAll(async () => {
  [wardA, wardB] = await seededWardIds();
});

const issue = (role: Parameters<typeof jsonRequest>[0], body: unknown) =>
  POST(jsonRequest(role, "/api/enrolment-codes", "POST", body), noParams);

async function issueOk(body: { escrowId: string; wardId: string; electionDate: string }) {
  const res = await issue("accreditation_officer", body);
  expect(res.status).toBe(201);
  return CreateEnrolmentCodeResponse.parse(await res.json());
}

describe("POST /api/enrolment-codes", () => {
  it("issues a short-lived code and stores only its hash", async () => {
    const body = {
      escrowId: await insertTestEscrow(),
      wardId: wardA,
      electionDate: uniqueElectionDate(),
    };
    const { code, expiresAt, issuerKeyId } = await issueOk(body);
    const minutes = (Date.parse(expiresAt) - Date.now()) / 60_000;
    expect(minutes).toBeGreaterThan(14);
    expect(minutes).toBeLessThanOrEqual(15);

    const [row] = await testDb()
      .select()
      .from(enrolmentCodes)
      .where(eq(enrolmentCodes.escrowId, body.escrowId));
    expect(row?.codeHash).toBe(await hashEnrolmentCode(code));
    expect(JSON.stringify(row)).not.toContain(code);

    const [key] = await testDb().select().from(issuerKeys).where(eq(issuerKeys.id, issuerKeyId));
    expect(key).toMatchObject({ wardId: body.wardId, electionDate: body.electionDate });
  });

  it("creates one issuer key per ward and date, shared by every observer there", async () => {
    const electionDate = uniqueElectionDate();
    await issueOk({ escrowId: await insertTestEscrow(), wardId: wardA, electionDate });
    await issueOk({ escrowId: await insertTestEscrow(), wardId: wardA, electionDate });
    await issueOk({ escrowId: await insertTestEscrow(), wardId: wardB, electionDate });
    const keysFor = (wardId: string) =>
      testDb()
        .select()
        .from(issuerKeys)
        .where(and(eq(issuerKeys.wardId, wardId), eq(issuerKeys.electionDate, electionDate)));
    expect(await keysFor(wardA)).toHaveLength(1);
    expect(await keysFor(wardB)).toHaveLength(1);
  });

  it("reissuing an unredeemed code replaces it", async () => {
    const body = {
      escrowId: await insertTestEscrow(),
      wardId: wardA,
      electionDate: uniqueElectionDate(),
    };
    const first = await issueOk(body);
    const second = await issueOk(body);
    const rows = await testDb()
      .select()
      .from(enrolmentCodes)
      .where(eq(enrolmentCodes.escrowId, body.escrowId));
    expect(rows).toHaveLength(1);
    expect(rows[0]?.codeHash).toBe(await hashEnrolmentCode(second.code));
    expect(rows[0]?.codeHash).not.toBe(await hashEnrolmentCode(first.code));
  });

  it("the same observer can be deployed to another ward or day", async () => {
    const escrowId = await insertTestEscrow();
    const electionDate = uniqueElectionDate();
    await issueOk({ escrowId, wardId: wardA, electionDate });
    await issueOk({ escrowId, wardId: wardB, electionDate });
    await issueOk({ escrowId, wardId: wardA, electionDate: uniqueElectionDate() });
  });

  it("404s for an unknown observer or ward; 400 for a bad date", async () => {
    const electionDate = uniqueElectionDate();
    const unknownObserver = await issue("accreditation_officer", {
      escrowId: crypto.randomUUID(),
      wardId: wardA,
      electionDate,
    });
    expect(unknownObserver.status).toBe(404);
    const unknownWard = await issue("accreditation_officer", {
      escrowId: await insertTestEscrow(),
      wardId: crypto.randomUUID(),
      electionDate,
    });
    expect(unknownWard.status).toBe(404);
    const badDate = await issue("accreditation_officer", {
      escrowId: await insertTestEscrow(),
      wardId: wardA,
      electionDate: "16/01/2027",
    });
    expect(badDate.status).toBe(400);
  });

  it("only accreditation officers can issue codes", async () => {
    const body = {
      escrowId: await insertTestEscrow(),
      wardId: wardA,
      electionDate: uniqueElectionDate(),
    };
    expect((await issue(null, body)).status).toBe(401);
    expect((await issue("admin", body)).status).toBe(403);
  });
});
