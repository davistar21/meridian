import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { SignedManifest } from "@meridian/core";
import { b64urlEncode, generateIssuerKey } from "@meridian/core";
import { verifyPack } from "@meridian/verifier";
import { unzipSync, zipSync } from "fflate";
import { beforeAll, describe, expect, it } from "vitest";
import { builtPack } from "../../../test/evidence";

type Files = Record<string, Uint8Array>;
const sha = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
const json = (value: unknown) => new TextEncoder().encode(JSON.stringify(value));
const parse = <T>(bytes: Uint8Array | undefined) =>
  JSON.parse(new TextDecoder().decode(bytes)) as T;

let pack: Awaited<ReturnType<typeof builtPack>>;
beforeAll(async () => {
  pack = await builtPack();
});

/** Unzip, let `edit` change files, optionally rewrite pack.json to match (a careful forger), re-zip. */
function tamper(edit: (files: Files) => void, { fixListing = false } = {}): Uint8Array {
  const files = unzipSync(pack.zip);
  edit(files);
  if (fixListing) {
    const listing = parse<{ files: { path: string; sha256: string; byteLength: number }[] }>(
      files["pack.json"],
    );
    listing.files = listing.files.map((f) => ({
      ...f,
      sha256: sha(files[f.path]!),
      byteLength: files[f.path]!.length,
    }));
    files["pack.json"] = json(listing);
  }
  return zipSync(files, { level: 0 });
}

const mediaPath = (files: Files) => Object.keys(files).find((p) => /\/media\./.test(p))!;
const failures = async (zip: Uint8Array, options = {}) =>
  (await verifyPack(zip, options)).checks.filter((c) => !c.ok).map((c) => c.detail);

describe("offline verifier on a real pack", () => {
  it("passes a genuine pack and prints the zip fingerprint", async () => {
    const report = await verifyPack(pack.zip);
    expect(report.checks.filter((c) => !c.ok)).toEqual([]);
    expect(report.ok).toBe(true);
    expect(report.zipSha256).toBe(sha(pack.zip));
    expect(report.packId).toBe(pack.packId);
    expect(report.issuerKeys).toHaveLength(1);
    expect(report.issuerKeys[0]!.serial).toMatch(/^[0-9A-F]{4}(-[0-9A-F]{4}){3}$/);
    expect(report.issuerKeys[0]!.onOfficialList).toBeNull();
    expect(report.notes.join(" ")).toContain("official list");
    expect(report.notes.join(" ")).toContain(pack.badId.slice(0, 8));
  });

  it("demo step 7: one changed byte in the video names the exact piece", async () => {
    let offset = 0;
    const zip = tamper((files) => {
      const manifest = parse<SignedManifest>(files[`reports/${pack.goodId}/manifest.json`]);
      offset = manifest.manifest.chunks[0]!.byteLength + 1; // inside piece 1
      const media = new Uint8Array(files[mediaPath(files)]!);
      media[offset] = media[offset]! ^ 0xff;
      files[mediaPath(files)] = media;
    });
    const failed = await failures(zip);
    expect(failed).toContain("Changed: its fingerprint no longer matches pack.json.");
    expect(failed).toContain("Video piece 1 was altered (seconds 2-4).");
    expect(offset).toBeGreaterThan(0);
  });

  it("still catches it when the forger also rewrites pack.json", async () => {
    const zip = tamper(
      (files) => {
        const media = new Uint8Array(files[mediaPath(files)]!);
        media[0] = media[0]! ^ 1;
        files[mediaPath(files)] = media;
      },
      { fixListing: true },
    );
    expect(await failures(zip)).toEqual(["Video piece 0 was altered (seconds 0-2)."]);
  });

  it("catches a changed place in the manifest (phone signature)", async () => {
    const zip = tamper(
      (files) => {
        const path = `reports/${pack.goodId}/manifest.json`;
        const signed = parse<SignedManifest>(files[path]);
        signed.manifest.placeId = crypto.randomUUID();
        files[path] = json(signed);
      },
      { fixListing: true },
    );
    expect((await failures(zip))[0]).toContain("phone's signature");
  });

  it("catches a swapped stamp, and the official list exposes it", async () => {
    const realKey = parse<{ publicKeySpki: string }>(
      unzipSync(pack.zip)[
        Object.keys(unzipSync(pack.zip)).find((p) => p.startsWith("issuer-keys/"))!
      ],
    );
    const fake = b64urlEncode((await generateIssuerKey()).publicKeySpki);
    const zip = tamper(
      (files) => {
        const path = Object.keys(files).find((p) => p.startsWith("issuer-keys/"))!;
        files[path] = json({ ...parse<object>(files[path]), publicKeySpki: fake });
      },
      { fixListing: true },
    );
    expect(await failures(zip)).toContain(
      "The code name was not genuinely issued under its stamp.",
    );

    const withList = await verifyPack(zip, { officialKeys: [realKey] });
    expect(withList.issuerKeys[0]!.onOfficialList).toBe(false);
    expect(
      withList.checks.some((c) => !c.ok && c.detail.includes("NOT on the official list")),
    ).toBe(true);

    const genuine = await verifyPack(pack.zip, { officialKeys: [realKey] });
    expect(genuine.ok).toBe(true);
    expect(genuine.issuerKeys[0]!.onOfficialList).toBe(true);
  });

  it("catches an edited custody log entry", async () => {
    const zip = tamper(
      (files) => {
        const entries = parse<{ action: string }[]>(files["custody-log.json"]);
        expect(entries.length).toBeGreaterThan(0);
        entries[0]!.action = "view_incident_media";
        files["custody-log.json"] = json(entries);
      },
      { fixListing: true },
    );
    expect((await failures(zip)).join(" ")).toContain("Edited");
  });

  it("flags files added after packing, and rejects non-zips", async () => {
    const zip = tamper((files) => {
      files["extra.txt"] = json("slipped in");
    });
    expect(await failures(zip)).toEqual([
      "In the zip but not listed in pack.json (added after packing).",
    ]);
    expect((await verifyPack(new Uint8Array([1, 2, 3]))).ok).toBe(false);
  });
});

describe("meridian-verify command", () => {
  const run = (zip: Uint8Array) => {
    const dir = mkdtempSync(join(tmpdir(), "meridian-verify-"));
    const path = join(dir, "pack.zip");
    writeFileSync(path, zip);
    try {
      return spawnSync("pnpm", ["--silent", "--filter", "@meridian/verifier", "verify", path], {
        encoding: "utf8",
        shell: process.platform === "win32",
      });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  };

  it("prints PASSED with exit code 0 for a genuine pack", () => {
    const res = run(pack.zip);
    expect(res.stdout).toContain("RESULT: PASSED");
    expect(res.status).toBe(0);
  });

  it("prints the failing piece with exit code 1 after a one-byte edit", () => {
    const zip = tamper((files) => {
      const media = new Uint8Array(files[mediaPath(files)]!);
      media[0] = media[0]! ^ 1;
      files[mediaPath(files)] = media;
    });
    const res = run(zip);
    expect(res.stdout).toContain("FAIL");
    expect(res.stdout).toContain("Video piece 0 was altered");
    expect(res.stdout).toContain("RESULT: FAILED");
    expect(res.status).toBe(1);
  });
});
