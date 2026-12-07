import { b64urlDecode, b64urlEncode, sealIdentity } from "@meridian/core";
import { desc, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { custodyLog, escrowRecords } from "../db/schema";
import { testDb } from "../../../test/helpers";
import { registerCustodianKey } from "./service";
import {
  makeCustodianKeyFile,
  parseCustodianKeyFile,
  unsealEscrow,
  UnsealError,
  type CustodianKeyFile,
} from "./unseal";

const identity = { name: "Test Observer", nin: "00000000000", phone: "+2340000000000" };
let A: CustodianKeyFile, B: CustodianKeyFile, C: CustodianKeyFile, oldA: CustodianKeyFile;
let escrowId: string;

async function sealFor(files: CustodianKeyFile[]) {
  const keys = await Promise.all(
    files.map(async (f) => {
      const key = await registerCustodianKey(testDb(), {
        custodian: f.custodian,
        publicKeySpki: f.publicKeySpki,
      });
      return {
        custodian: f.custodian,
        custodianKeyId: key.custodianKeyId,
        publicKeySpki: b64urlDecode(f.publicKeySpki),
      };
    }),
  );
  const sealed = await sealIdentity(identity, keys);
  const [row] = await testDb()
    .insert(escrowRecords)
    .values(sealed)
    .returning({ id: escrowRecords.id });
  return row!.id;
}

const lastCustody = async () =>
  (await testDb().select().from(custodyLog).orderBy(desc(custodyLog.seq)).limit(1))[0];

beforeAll(async () => {
  [oldA, A, B, C] = await Promise.all([
    makeCustodianKeyFile("A"),
    makeCustodianKeyFile("A"),
    makeCustodianKeyFile("B"),
    makeCustodianKeyFile("C"),
  ]);
  await registerCustodianKey(testDb(), { custodian: "A", publicKeySpki: oldA.publicKeySpki }); // retired when A's new key is registered
  escrowId = await sealFor([A, B, C]);
}, 60_000);

describe("unsealEscrow", () => {
  it("opens with any two keyholders and logs who took part, not who was revealed", async () => {
    expect(await unsealEscrow(testDb(), escrowId, [A, B])).toEqual(identity);
    const entry = await lastCustody();
    expect(entry).toMatchObject({
      action: "unseal",
      actorUserId: null,
      subject: { escrowId, custodians: "A+B" },
    });
    expect(JSON.stringify(entry)).not.toContain(identity.name);

    expect(await unsealEscrow(testDb(), escrowId, [C, B])).toEqual(identity);
    expect((await lastCustody())?.subject).toEqual({ escrowId, custodians: "B+C" });
  });

  it("refuses the same keyholder twice", async () => {
    await expect(unsealEscrow(testDb(), escrowId, [A, A])).rejects.toThrow(
      "two different keyholders are needed",
    );
  });

  it("refuses a key that isn't the one the identity was locked with", async () => {
    await expect(unsealEscrow(testDb(), escrowId, [oldA, B])).rejects.toThrow(
      "not the key this identity was locked with",
    );
  });

  it("refuses an unknown escrow id", async () => {
    await expect(unsealEscrow(testDb(), crypto.randomUUID(), [A, B])).rejects.toBeInstanceOf(
      UnsealError,
    );
  });

  it("fails on a tampered record and logs nothing", async () => {
    const [row] = await testDb().select().from(escrowRecords).where(eq(escrowRecords.id, escrowId));
    const bytes = b64urlDecode(row!.ciphertext);
    bytes[0] = bytes[0]! ^ 1;
    const [tampered] = await testDb()
      .insert(escrowRecords)
      .values({ ...row!, id: crypto.randomUUID(), ciphertext: b64urlEncode(bytes) })
      .returning({ id: escrowRecords.id });
    const before = await lastCustody();
    await expect(unsealEscrow(testDb(), tampered!.id, [A, B])).rejects.toThrow(
      "wrong shares or tampered record",
    );
    expect((await lastCustody())?.seq).toBe(before?.seq);
  });

  it("reads key files back, and rejects anything else", () => {
    expect(parseCustodianKeyFile(JSON.stringify(A))).toEqual(A);
    expect(() => parseCustodianKeyFile("{}")).toThrow("not a Meridian keyholder key file");
    expect(() => parseCustodianKeyFile("nope")).toThrow("not a Meridian keyholder key file");
  });
});
