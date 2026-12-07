import {
  type CustodianPublicKey,
  RegisterObserverResponse,
  decryptShare,
  sealIdentity,
  unsealIdentity,
} from "@meridian/core";
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { escrowRecords } from "@/server/db/schema";
import type { EscrowInput } from "@/server/trust/service";
import { noParams, testDb } from "../../../../test/helpers";
import {
  type TestCustodian,
  jsonRequest,
  makeCustodians,
  registerCustodians,
} from "../../../../test/trust";
import { POST } from "./route";

const identity = { name: "Ada Synthetic", nin: "00000000000", phone: "+2340000000000" };

let custodians: TestCustodian[];
let sealTo: CustodianPublicKey[];
beforeAll(async () => {
  custodians = await makeCustodians();
  sealTo = await registerCustodians(custodians);
}, 120_000);

const post = (role: Parameters<typeof jsonRequest>[0], escrow: unknown) =>
  POST(jsonRequest(role, "/api/observers", "POST", { escrow }), noParams);

describe("POST /api/observers", () => {
  it("stores a sealed identity that two custodians can later open", async () => {
    const escrow = await sealIdentity(identity, sealTo);
    const res = await post("accreditation_officer", escrow);
    expect(res.status).toBe(201);
    const { escrowId } = RegisterObserverResponse.parse(await res.json());

    const [row] = await testDb().select().from(escrowRecords).where(eq(escrowRecords.id, escrowId));
    expect(JSON.stringify(row)).not.toContain("Ada");
    const shares = row!.shares as EscrowInput["shares"];
    const opened = await Promise.all(
      ["A", "C"].map((c) =>
        decryptShare(
          custodians.find((k) => k.custodian === c)!.privateKeyPkcs8,
          shares.find((s) => s.custodian === c)!.encryptedShare,
        ),
      ),
    );
    expect(
      await unsealIdentity({ schemeVersion: 1, ciphertext: row!.ciphertext, iv: row!.iv }, opened),
    ).toEqual(identity);
  });

  it("refuses escrow sealed to a retired key or missing a custodian", async () => {
    const escrow = await sealIdentity(identity, sealTo);
    const stale = {
      ...escrow,
      shares: escrow.shares.map((s) =>
        s.custodian === "B" ? { ...s, custodianKeyId: "ck_old" } : s,
      ),
    };
    expect((await post("accreditation_officer", stale)).status).toBe(400);
    const duplicated = {
      ...escrow,
      shares: [escrow.shares[0], escrow.shares[0], escrow.shares[2]],
    };
    expect((await post("accreditation_officer", duplicated)).status).toBe(400);
  });

  it("only accreditation officers can register observers", async () => {
    const escrow = await sealIdentity(identity, sealTo);
    expect((await post(null, escrow)).status).toBe(401);
    expect((await post("admin", escrow)).status).toBe(403);
    expect((await post("vetted_analyst", escrow)).status).toBe(403);
  });
});
