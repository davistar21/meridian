import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { b64urlDecode, sealIdentity } from "@meridian/core";
import { afterAll, describe, expect, it } from "vitest";
import { escrowRecords } from "../db/schema";
import { registerCustodianKey } from "./service";
import { parseCustodianKeyFile } from "./unseal";
import { TEST_DATABASE_URL } from "../../../test/env";
import { testDb } from "../../../test/helpers";

const dir = mkdtempSync(join(tmpdir(), "meridian-ceremony-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const pnpm = (...args: string[]) =>
  spawnSync("pnpm", ["--silent", ...args], {
    encoding: "utf8",
    cwd: join(import.meta.dirname, "../../.."),
    env: { ...process.env, DATABASE_URL: TEST_DATABASE_URL },
    shell: process.platform === "win32",
  });

describe("custodian-key and unseal commands", () => {
  it("make keys, seal an identity, unseal it with two keyholders", async () => {
    for (const letter of ["A", "B", "C"]) {
      const res = pnpm("custodian-key", letter, "--out", join(dir, `custodian-${letter}-key.json`));
      expect(res.status).toBe(0);
      expect(res.stdout).toContain(`custodian-${letter}-key.json`);
      expect(res.stdout).not.toContain("privateKeyPkcs8");
    }
    // Making a key again never overwrites the first one.
    expect(
      pnpm("custodian-key", "A", "--out", join(dir, join(dir, "custodian-A-key.json"))).status,
    ).toBe(1);

    const files = ["A", "B", "C"].map((l) =>
      parseCustodianKeyFile(readFileSync(join(dir, `custodian-${l}-key.json`), "utf8")),
    );
    const keys = await Promise.all(
      files.map(async (f) => ({
        custodian: f.custodian,
        custodianKeyId: (
          await registerCustodianKey(testDb(), {
            custodian: f.custodian,
            publicKeySpki: f.publicKeySpki,
          })
        ).custodianKeyId,
        publicKeySpki: b64urlDecode(f.publicKeySpki),
      })),
    );
    const sealed = await sealIdentity({ name: "Ceremony Observer", nin: "11111111111" }, keys);
    const [row] = await testDb()
      .insert(escrowRecords)
      .values(sealed)
      .returning({ id: escrowRecords.id });

    const ok = pnpm(
      "unseal",
      row!.id,
      "--key",
      join(dir, "custodian-C-key.json"),
      "--key",
      join(dir, "custodian-A-key.json"),
    );
    expect(ok.status).toBe(0);
    expect(ok.stdout).toContain("name: Ceremony Observer");
    expect(ok.stdout).toContain("keyholders C + A");
    expect(ok.stdout).toContain("recorded in the custody log");

    const same = pnpm(
      "unseal",
      row!.id,
      "--key",
      join(dir, "custodian-A-key.json"),
      "--key",
      join(dir, "custodian-A-key.json"),
    );
    expect(same.status).toBe(1);
    expect(same.stderr).toContain("two different keyholders");
    expect(same.stdout).not.toContain("Ceremony Observer");
  }, 120_000);
});
