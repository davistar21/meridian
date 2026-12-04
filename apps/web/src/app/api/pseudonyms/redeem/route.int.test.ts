import {
  CreateEnrolmentCodeResponse,
  IssuerKeyResponse,
  RedeemPseudonymResponse,
  b64urlDecode,
  b64urlEncode,
  blind,
  finalize,
  generatePseudonym,
  verifyPseudonym,
} from "@meridian/core";
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { enrolmentCodes } from "@/server/db/schema";
import { hashEnrolmentCode } from "@/server/trust/service";
import { noParams, testDb } from "../../../../../test/helpers";
import {
  insertTestEscrow,
  jsonRequest,
  seededWardIds,
  uniqueElectionDate,
} from "../../../../../test/trust";
import { POST as issueCode } from "../../enrolment-codes/route";
import { GET as getIssuerKey } from "../../issuer-keys/[id]/route";
import { POST } from "./route";

let wardId: string;
beforeAll(async () => {
  [wardId] = await seededWardIds();
});

/** What an accreditation officer does: register (stubbed) and issue a code. */
async function deploy() {
  const body = { escrowId: await insertTestEscrow(), wardId, electionDate: uniqueElectionDate() };
  const res = await issueCode(
    jsonRequest("accreditation_officer", "/api/enrolment-codes", "POST", body),
    noParams,
  );
  const { code, issuerKeyId } = CreateEnrolmentCodeResponse.parse(await res.json());
  // As the phone does: fetch the public key named in the QR, before redeeming.
  const keyRes = await getIssuerKey(jsonRequest(null, `/api/issuer-keys/${issuerKeyId}`, "GET"), {
    params: Promise.resolve({ id: issuerKeyId }),
  });
  const key = IssuerKeyResponse.parse(await keyRes.json());
  expect(key).toMatchObject({ wardId: body.wardId, electionDate: body.electionDate });
  return { ...body, code, issuerKeyId, issuerSpki: b64urlDecode(key.publicKeySpki) };
}

const redeem = (body: unknown) =>
  POST(jsonRequest(null, "/api/pseudonyms/redeem", "POST", body), noParams);

describe("POST /api/pseudonyms/redeem", () => {
  it("phone blinds → server signs blind → phone unblinds a valid credential", async () => {
    const d = await deploy();
    const pseudonym = generatePseudonym();
    const { blindedMessage, inv } = await blind(pseudonym, d.issuerSpki);

    const res = await redeem({ code: d.code, blindedMessage: b64urlEncode(blindedMessage) });
    expect(res.status).toBe(200);
    const out = RedeemPseudonymResponse.parse(await res.json());
    expect(out).toMatchObject({
      issuerKeyId: d.issuerKeyId,
      wardId: d.wardId,
      electionDate: d.electionDate,
    });

    const signature = await finalize(
      pseudonym,
      d.issuerSpki,
      b64urlDecode(out.blindSignature),
      inv,
    );
    expect(await verifyPseudonym(d.issuerSpki, pseudonym, signature)).toBe(true);
  });

  it("a code works once; then the observer can't get another for that ward and day", async () => {
    const d = await deploy();
    const blinded = async () =>
      b64urlEncode((await blind(generatePseudonym(), d.issuerSpki)).blindedMessage);
    expect((await redeem({ code: d.code, blindedMessage: await blinded() })).status).toBe(200);
    expect((await redeem({ code: d.code, blindedMessage: await blinded() })).status).toBe(403);

    const again = await issueCode(
      jsonRequest("accreditation_officer", "/api/enrolment-codes", "POST", {
        escrowId: d.escrowId,
        wardId: d.wardId,
        electionDate: d.electionDate,
      }),
      noParams,
    );
    expect(again.status).toBe(409);
  });

  it("accepts the code as typed by a person (lowercase, spaces, O for 0)", async () => {
    const d = await deploy();
    const typed = d.code.toLowerCase().replace(/-/g, " ").replace(/0/g, "o");
    const { blindedMessage } = await blind(generatePseudonym(), d.issuerSpki);
    expect(
      (await redeem({ code: typed, blindedMessage: b64urlEncode(blindedMessage) })).status,
    ).toBe(200);
  });

  it("gives the same answer for unknown and expired codes", async () => {
    const d = await deploy();
    const { blindedMessage } = await blind(generatePseudonym(), d.issuerSpki);
    const bm = b64urlEncode(blindedMessage);

    const unknown = await redeem({ code: "AAAA-BBBB-CCCC", blindedMessage: bm });
    await testDb()
      .update(enrolmentCodes)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(enrolmentCodes.codeHash, await hashEnrolmentCode(d.code)));
    const expired = await redeem({ code: d.code, blindedMessage: bm });

    expect(unknown.status).toBe(403);
    expect(expired.status).toBe(403);
    const message = async (r: Response) =>
      ((await r.json()) as { error: { message: string } }).error.message;
    expect(await message(unknown)).toBe(await message(expired));
  });

  it("rejects a malformed blinded message without using up the code", async () => {
    const d = await deploy();
    const short = await redeem({ code: d.code, blindedMessage: b64urlEncode(new Uint8Array(32)) });
    expect(short.status).toBe(400);
    const tooBig = await redeem({
      code: d.code,
      blindedMessage: b64urlEncode(new Uint8Array(256).fill(0xff)),
    });
    expect(tooBig.status).toBe(400);

    const { blindedMessage } = await blind(generatePseudonym(), d.issuerSpki);
    expect(
      (await redeem({ code: d.code, blindedMessage: b64urlEncode(blindedMessage) })).status,
    ).toBe(200);
  });
});
