/**
 * Key ceremony for one escrow keyholder. Run on the keyholder's own computer:
 *   pnpm custodian-key A [--out path]
 * Saves the private key file locally and prints the public half for the admin.
 */
import { writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { Custodian } from "@meridian/core";
import { makeCustodianKeyFile } from "../src/server/trust/unseal";

const out = (text: string) => process.stdout.write(`${text}\n`);
const args = process.argv.slice(2);
const letter = Custodian.safeParse(args[0]?.toUpperCase());
const outIndex = args.indexOf("--out");
if (!letter.success || (outIndex !== -1 && !args[outIndex + 1])) {
  process.stderr.write("Usage: pnpm custodian-key <A|B|C> [--out <file>]\n");
  process.exit(2);
}

const custodian = letter.data;
const from = process.env.INIT_CWD ?? process.cwd();
const path = resolve(
  from,
  outIndex === -1 ? `custodian-${custodian}-key.json` : (args[outIndex + 1] ?? ""),
);

out(`Making a new key for keyholder ${custodian} (takes a few seconds)...`);
const file = await makeCustodianKeyFile(custodian);
try {
  await writeFile(path, `${JSON.stringify(file, null, 2)}\n`, { flag: "wx", mode: 0o600 });
} catch {
  process.stderr.write(
    `Not saved: ${path} already exists or can't be written. Nothing was overwritten.\n`,
  );
  process.exit(1);
}

out("");
out(`Saved your PRIVATE key file: ${path}`);
out("  - Move it to your own USB stick and delete it from this computer.");
out("  - Anyone holding this file holds your share of the unlock power. Never email it.");
out("  - If it is lost, make a new key and have the admin register it.");
out("");
out("Send ONLY this public half to the Meridian admin (POST /api/custodian-keys):");
out(JSON.stringify({ custodian, publicKeySpki: file.publicKeySpki }));
