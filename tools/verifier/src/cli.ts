#!/usr/bin/env node
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { formatReport } from "./format";
import { verifyPack, type OfficialKey } from "./verify";

const USAGE = `Usage: meridian-verify <pack.zip> [--official-keys <keys.json>] [--json]

Checks a Meridian evidence pack with no network access.
  --official-keys  JSON list of the CSO's official stamps ([{ "publicKeySpki": "..." }, ...]).
                   Any stamp in the pack that is not on it fails.
  --json           Print the full result as JSON instead of text.
Exit code: 0 passed, 1 failed, 2 could not run.`;

async function main(args: string[]): Promise<number> {
  let packPath: string | undefined;
  let keysPath: string | undefined;
  let asJson = false;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "--official-keys") keysPath = args[++i];
    else if (arg === "--json") asJson = true;
    else if (arg === "--help" || arg === "-h") {
      process.stdout.write(`${USAGE}\n`);
      return 0;
    } else if (arg && !packPath) packPath = arg;
  }
  if (!packPath || (args.includes("--official-keys") && !keysPath)) {
    process.stderr.write(`${USAGE}\n`);
    return 2;
  }

  // pnpm runs scripts inside the package folder; resolve paths from where the user typed the command.
  const from = process.env.INIT_CWD ?? process.cwd();
  let zip: Uint8Array;
  let officialKeys: OfficialKey[] | undefined;
  try {
    zip = new Uint8Array(await readFile(resolve(from, packPath)));
    if (keysPath)
      officialKeys = JSON.parse(await readFile(resolve(from, keysPath), "utf8")) as OfficialKey[];
  } catch (err) {
    process.stderr.write(`Could not read input: ${(err as Error).message}\n`);
    return 2;
  }

  const report = await verifyPack(zip, officialKeys ? { officialKeys } : {});
  process.stdout.write(asJson ? `${JSON.stringify(report, null, 2)}\n` : formatReport(report));
  return report.ok ? 0 : 1;
}

process.exitCode = await main(process.argv.slice(2));
