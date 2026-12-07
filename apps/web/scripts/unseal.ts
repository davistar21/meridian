/**
 * Unseal ceremony: two keyholders, one computer, one identity.
 *   pnpm unseal <escrowId> [--key <file> --key <file>]
 * Prompts for the two key files if --key isn't given. The identity is shown on
 * screen only and never saved. The unseal is written to the custody log.
 */
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { createInterface } from "node:readline/promises";
import { Id } from "@meridian/core";
import { createDb } from "../src/server/db/connect";
import {
  parseCustodianKeyFile,
  unsealEscrow,
  UnsealError,
  type CustodianKeyFile,
} from "../src/server/trust/unseal";

const out = (text: string) => process.stdout.write(`${text}\n`);
const fail = (text: string, code = 1): never => {
  process.stderr.write(`${text}\n`);
  process.exit(code);
};

const args = process.argv.slice(2);
const escrowId = Id.safeParse(args[0]);
if (!escrowId.success) fail("Usage: pnpm unseal <escrowId> [--key <file> --key <file>]", 2);
const url = process.env.DATABASE_URL ?? fail("DATABASE_URL is required.", 2);
const from = process.env.INIT_CWD ?? process.cwd();

let keyPaths = args.flatMap((arg, i) => {
  const next = args[i + 1];
  return arg === "--key" && next ? [next] : [];
});
if (keyPaths.length === 0) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  keyPaths = [
    await rl.question("Keyholder 1, path to your key file: "),
    await rl.question("Keyholder 2, path to your key file: "),
  ];
  rl.close();
}
if (keyPaths.length !== 2) fail("Exactly two key files are needed.", 2);

const files: CustodianKeyFile[] = [];
for (const path of keyPaths) {
  try {
    files.push(parseCustodianKeyFile(await readFile(resolve(from, path.trim()), "utf8")));
  } catch (err) {
    fail(err instanceof UnsealError ? `${path}: ${err.message}` : `Could not read ${path}.`);
  }
}

const [first, second] = files;
if (!first || !second || !escrowId.success) fail("Exactly two key files are needed.", 2);
const pair = [first, second] as [CustodianKeyFile, CustodianKeyFile];
const id = escrowId.data as string;

const { db, sql } = createDb(url, { max: 1 });
try {
  const identity = await unsealEscrow(db, id, pair);
  out("");
  out(`Identity for escrow ${id} (keyholders ${pair[0].custodian} + ${pair[1].custodian}):`);
  for (const [field, value] of Object.entries(identity)) out(`  ${field}: ${String(value)}`);
  out("");
  out("This unseal has been recorded in the custody log. Nothing was saved to disk.");
} catch (err) {
  fail(
    err instanceof UnsealError ? err.message : "The unseal failed. Nothing was revealed or logged.",
  );
} finally {
  await sql.end();
}
