import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Guard rail: server code must never read the client's IP address or user agent.
 * If this fails, remove the access. Don't weaken the test.
 */
const FORBIDDEN = [/x-forwarded-for/i, /x-real-ip/i, /cf-connecting-ip/i, /user-agent/i, /\.ip\b/];
const ROOTS = ["src/server", "src/app/api"];

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return files(path);
    return /\.(ts|tsx)$/.test(name) && !name.endsWith(".test.ts") ? [path] : [];
  });
}

describe("privacy guard", () => {
  it("no server code reads client IP or user agent", () => {
    const offenders = ROOTS.flatMap(files).flatMap((file) => {
      const text = readFileSync(file, "utf8");
      return FORBIDDEN.filter((re) => re.test(text)).map((re) => `${file}: ${re}`);
    });
    expect(offenders).toEqual([]);
    // Reads every server file, which is slow while the whole suite runs in parallel.
  }, 30_000);
});
