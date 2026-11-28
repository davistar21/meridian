import { Writable } from "node:stream";
import { describe, expect, it } from "vitest";
import { createLogger } from "./logger";

function capture() {
  const lines: string[] = [];
  const destination = new Writable({
    write(chunk, _enc, done) {
      lines.push(String(chunk));
      done();
    },
  });
  return { log: createLogger({ level: "info", destination }), lines };
}

describe("logger redaction", () => {
  it("redacts identifying fields at the top level and when nested", () => {
    const { log, lines } = capture();
    log.info(
      {
        phone: "08012345678",
        report: { location: { lat: 6.52, lng: 3.37 }, pseudonym: "abc" },
        deep: { a: { nin: "12345678901" } },
        wardId: "keep-me",
      },
      "test",
    );
    const out = lines.join("");
    expect(out).not.toContain("08012345678");
    expect(out).not.toContain("6.52");
    expect(out).not.toContain("12345678901");
    expect(out).not.toContain('"abc"');
    expect(out).toContain("keep-me");
    expect(out).toContain("[redacted]");
  });
});
