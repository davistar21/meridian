import { b64urlEncode, utf8 } from "@meridian/core";
import { zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { formatReport } from "./format";
import { keySerial, verifyPack } from "./verify";

describe("verifyPack basics", () => {
  it("fails a file that isn't a zip", async () => {
    const report = await verifyPack(utf8("not a zip"));
    expect(report.ok).toBe(false);
    expect(report.checks).toEqual([
      { subject: "zip", ok: false, detail: "The file is not a readable zip." },
    ]);
  });

  it("fails a zip with no pack.json", async () => {
    const report = await verifyPack(zipSync({ "a.txt": utf8("hi") }));
    expect(report.ok).toBe(false);
    expect(report.checks[0]?.subject).toBe("pack.json");
  });

  it("says so when a pack has no reports", async () => {
    const empty = zipSync({
      "pack.json": utf8(JSON.stringify({ packId: "p", incidentId: "i", files: [] })),
    });
    const report = await verifyPack(empty);
    expect(report.checks.every((c) => c.ok)).toBe(true);
    expect(report.notes).toContain("This pack contains no accepted reports.");
  });
});

describe("keySerial", () => {
  it("is 16 hex digits in groups of four, and differs per key", async () => {
    const a = await keySerial(b64urlEncode(utf8("key a")));
    const b = await keySerial(b64urlEncode(utf8("key b")));
    expect(a).toMatch(/^[0-9A-F]{4}(-[0-9A-F]{4}){3}$/);
    expect(a).not.toBe(b);
  });
});

describe("formatReport", () => {
  it("ends with the overall result", async () => {
    const text = formatReport(await verifyPack(utf8("x")));
    expect(text).toContain("FAIL  zip: The file is not a readable zip.");
    expect(text.trim().endsWith("RESULT: FAILED")).toBe(true);
  });
});
