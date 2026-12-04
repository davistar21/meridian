import {
  type Custodian,
  type Role,
  b64urlDecode,
  b64urlEncode,
  generateCustodianKey,
} from "@meridian/core";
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
