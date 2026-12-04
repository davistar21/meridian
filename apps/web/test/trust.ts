import { type Custodian, b64urlEncode, generateCustodianKey } from "@meridian/core";
import { requestAs } from "./helpers";
import type { Role } from "@meridian/core";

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
