import { mkdir, writeFile } from "node:fs/promises";
import { b64urlEncode, generateCustodianKey } from "@meridian/core";
import { createDb } from "../src/server/db/connect";
import { registerCustodianKey } from "../src/server/trust/service";

/**
 * Demo key ceremony for custodians A, B and C, for local development only.
 * Real custodians make their keys offline and only ever hand over the public
 * half. Here the private halves go to apps/web/.custodians/ (git-ignored) so
 * the unseal flow can be demonstrated.
 */
const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is required");
if (process.env.NODE_ENV === "production") throw new Error("Refusing to run in production");

const { db, sql } = createDb(url, { max: 1 });
await mkdir(".custodians", { recursive: true });
for (const custodian of ["A", "B", "C"] as const) {
  const key = await generateCustodianKey();
  const registered = await registerCustodianKey(db, {
    custodian,
    publicKeySpki: b64urlEncode(key.publicKeySpki),
  });
  await writeFile(
    `.custodians/${custodian}.json`,
    JSON.stringify({ ...registered, privateKeyPkcs8: b64urlEncode(key.privateKeyPkcs8) }, null, 2),
    { mode: 0o600 },
  );
  process.stdout.write(`custodian ${custodian}: ${registered.custodianKeyId}\n`);
}
await sql.end();
