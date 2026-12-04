import {
  type Custodian,
  type Role,
  b64urlDecode,
  b64urlEncode,
  generateCustodianKey,
} from "@meridian/core";
import { escrowRecords, wards } from "../src/server/db/schema";
import { registerCustodianKey } from "../src/server/trust/service";
import { requestAs, testDb } from "./helpers";

export interface TestCustodian {
  custodian: Custodian;
  publicKeySpki: string;
  privateKeyPkcs8: Uint8Array;
}

/** Three fresh custodian key pairs (slow: RSA-3072). Generate once per file. */
export async function makeCustodians(): Promise<TestCustodian[]> {
  const keys = await Promise.all([
    generateCustodianKey(),
    generateCustodianKey(),
    generateCustodianKey(),
  ]);
  return (["A", "B", "C"] as const).map((custodian, i) => ({
    custodian,
    publicKeySpki: b64urlEncode(keys[i]!.publicKeySpki),
    privateKeyPkcs8: keys[i]!.privateKeyPkcs8,
  }));
}

/** A JSON request as a seeded role (or signed out). */
export function jsonRequest(role: Role | null, url: string, method: string, body?: unknown) {
  return requestAs(role, url, {
    method,
    headers: { "content-type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

/** Register the custodians' keys and return them as `sealIdentity` expects. */
export async function registerCustodians(custodians: TestCustodian[]) {
  return Promise.all(
    custodians.map(async (c) => {
      const key = await registerCustodianKey(testDb(), c);
      return {
        custodian: c.custodian,
        custodianKeyId: key.custodianKeyId,
        publicKeySpki: b64urlDecode(c.publicKeySpki),
      };
    }),
  );
}

/** An escrow row with placeholder ciphertext, for tests that don't need to unseal. */
export async function insertTestEscrow(): Promise<string> {
  const [row] = await testDb()
    .insert(escrowRecords)
    .values({ schemeVersion: 1, ciphertext: "AA", iv: "AA", shares: [] })
    .returning({ id: escrowRecords.id });
  return row!.id;
}

/** Two seeded ward IDs. */
export async function seededWardIds(): Promise<[string, string]> {
  const rows = await testDb().select({ id: wards.id }).from(wards).limit(2);
  return [rows[0]!.id, rows[1]!.id];
}

/** A unique far-future election date, so tests never share issuer keys or codes. */
export function uniqueElectionDate(): string {
  const day = new Date(Date.UTC(2100, 0, 1) + Math.floor(Math.random() * 3_000_000) * 86_400_000);
  return day.toISOString().slice(0, 10);
}
