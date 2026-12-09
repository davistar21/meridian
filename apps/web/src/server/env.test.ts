import { describe, expect, it } from "vitest";
import { parseEnv } from "./env";

const base = {
  DATABASE_URL: "postgres://u:p@localhost:5432/db",
  BLOB_CONNECTION_STRING: "UseDevelopmentStorage=true",
};

describe("env", () => {
  it("applies safe defaults", () => {
    const e = parseEnv(base);
    expect(e.CLASSIFIER_PROVIDER).toBe("mock");
    expect(e.AUTH_DEV_LOGIN).toBe(false);
    expect(e.ELECTION_WINDOW_OPENS).toBe("06:00");
    expect(e.ELECTION_WINDOW_CLOSES).toBe("23:59");
    expect(e.ELECTION_WINDOW_CLOSES_DAYS_AFTER).toBe(1);
    expect(e.LATE_SUBMISSION_DAYS).toBe(7);
  });

  it("rejects a missing database URL", () => {
    expect(() => parseEnv({ BLOB_CONNECTION_STRING: "x" })).toThrow();
  });

  it("requires a 32-byte issuer key secret in production", () => {
    const prod = { ...base, NODE_ENV: "production" };
    expect(() => parseEnv(prod)).toThrow(/ISSUER_KEY_ENC_KEY/);
    expect(() => parseEnv({ ...prod, ISSUER_KEY_ENC_KEY: "too-short" })).toThrow();
    expect(parseEnv({ ...prod, ISSUER_KEY_ENC_KEY: "A".repeat(43) }).ISSUER_KEY_ENC_KEY).toBe(
      "A".repeat(43),
    );
  });

  it("rejects malformed election window times", () => {
    expect(() => parseEnv({ ...base, ELECTION_WINDOW_OPENS: "6am" })).toThrow();
    expect(() => parseEnv({ ...base, ELECTION_WINDOW_CLOSES: "24:00" })).toThrow();
    expect(parseEnv({ ...base, LATE_SUBMISSION_DAYS: "3" }).LATE_SUBMISSION_DAYS).toBe(3);
    expect(parseEnv({ ...base, ELECTION_WINDOW_OPENS: "07:30" }).ELECTION_WINDOW_OPENS).toBe(
      "07:30",
    );
  });

  it("refuses dev login in production", () => {
    expect(() => parseEnv({ ...base, NODE_ENV: "production", AUTH_DEV_LOGIN: "true" })).toThrow(
      /AUTH_DEV_LOGIN/,
    );
  });
});
