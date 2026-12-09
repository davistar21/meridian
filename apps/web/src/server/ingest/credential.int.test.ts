import { b64urlDecode, b64urlEncode, sha256Hex } from "@meridian/core";
import { beforeAll, describe, expect, it } from "vitest";
import { testDb } from "../../../test/helpers";
import { issueCredential, middayOf, seededWardIds, uniqueElectionDate } from "../../../test/trust";
import { checkCredential } from "./credential";

const settings = { opens: "06:00", closes: "23:59", closesDaysAfter: 1, lateSubmissionDays: 7 };
const DAY = 24 * 60 * 60 * 1000;

let wardA: string;
let wardB: string;
beforeAll(async () => {
  [wardA, wardB] = await seededWardIds();
});

const check = (cred: Parameters<typeof checkCredential>[1], now: Date) =>
  checkCredential(testDb(), cred, now, settings);

describe("checkCredential", () => {
  it("accepts a genuine code name and returns only its hash", async () => {
    const date = uniqueElectionDate();
    const cred = await issueCredential(wardA, date);
    const result = await check(cred, middayOf(date));
    expect(result).toMatchObject({ ok: true, issuerKeyId: cred.issuerKeyId });
    expect(result.pseudonymHash).toBe(await sha256Hex(b64urlDecode(cred.pseudonym)));
    expect(JSON.stringify(result)).not.toContain(cred.pseudonym);
  });

  it("rejects a forged signature or a made-up code name", async () => {
    const date = uniqueElectionDate();
    const cred = await issueCredential(wardA, date);
    const sig = b64urlDecode(cred.signature);
    sig[5] = (sig[5] ?? 0) ^ 1;
    expect(await check({ ...cred, signature: b64urlEncode(sig) }, middayOf(date))).toMatchObject({
      ok: false,
      reason: "invalid_pseudonym",
    });
    const madeUp = b64urlEncode(crypto.getRandomValues(new Uint8Array(32)));
    expect(await check({ ...cred, pseudonym: madeUp }, middayOf(date))).toMatchObject({
      reason: "invalid_pseudonym",
    });
  });

  it("rejects a code name claiming another ward or day, or an unknown key", async () => {
    const date = uniqueElectionDate();
    const cred = await issueCredential(wardA, date);
    expect(await check({ ...cred, wardId: wardB }, middayOf(date))).toMatchObject({
      reason: "credential_mismatch",
    });
    expect(await check({ ...cred, electionDate: "2099-01-01" }, middayOf(date))).toMatchObject({
      reason: "credential_mismatch",
    });
    expect(await check({ ...cred, issuerKeyId: "ik_nope" }, middayOf(date))).toMatchObject({
      reason: "unknown_issuer_key",
    });
  });

  it("works from the window opening until 7 days after it closes, and not outside", async () => {
    const date = uniqueElectionDate();
    const cred = await issueCredential(wardA, date);
    const opens = new Date(`${date}T06:00:00+01:00`);
    const lateDeadline = new Date(new Date(`${date}T23:59:59.999+01:00`).getTime() + 8 * DAY);
    expect((await check(cred, opens)).ok).toBe(true);
    expect((await check(cred, lateDeadline)).ok).toBe(true);
    expect(await check(cred, new Date(opens.getTime() - 1))).toMatchObject({
      reason: "outside_election_window",
    });
    expect(await check(cred, new Date(lateDeadline.getTime() + 1))).toMatchObject({
      reason: "outside_election_window",
    });
  });
});
