import {
  type Custodian,
  type Role,
  b64urlDecode,
  b64urlEncode,
  blind,
  blindSign,
  finalize,
  generateCustodianKey,
  generatePseudonym,
} from "@meridian/core";
import { escrowRecords, wards } from "../src/server/db/schema";
import { openPrivateKey, vaultKey } from "../src/server/trust/key-vault";
import { getOrCreateIssuerKey, registerCustodianKey } from "../src/server/trust/service";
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
  const day = new Date(Date.UTC(2100, 0, 1) + Math.floor(Math.random() * 30_000) * 86_400_000);
  return day.toISOString().slice(0, 10);
}

/** A genuine pseudonym credential for a ward and date, issued through the real blind-signing flow. */
export async function issueCredential(wardId: string, electionDate: string) {
  const key = await getOrCreateIssuerKey(testDb(), wardId, electionDate);
  const spki = b64urlDecode(key.publicKeySpki);
  const pseudonym = generatePseudonym();
  const { blindedMessage, inv } = await blind(pseudonym, spki);
  const privateKey = await openPrivateKey(vaultKey(), key.id, {
    ciphertext: key.privateKeyCiphertext,
    iv: key.privateKeyIv,
  });
  const signature = await finalize(
    pseudonym,
    spki,
    await blindSign(privateKey, blindedMessage),
    inv,
  );
  return {
    pseudonym: b64urlEncode(pseudonym),
    signature: b64urlEncode(signature),
    issuerKeyId: key.id,
    wardId,
    electionDate,
  };
}

/** Noon, Nigeria time, on the given election date: inside the default window. */
export function middayOf(electionDate: string): Date {
  return new Date(`${electionDate}T12:00:00+01:00`);
}

/**
 * An election date whose window contains "now" at any hour: yesterday in
 * Nigeria time (window runs 06:00 yesterday to 23:59 today by default).
 */
export function electionDateCoveringNow(): string {
  const watNow = new Date(Date.now() + 60 * 60 * 1000);
  return new Date(watNow.getTime() - 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}
