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

  it("refuses dev login in production", () => {
    expect(() => parseEnv({ ...base, NODE_ENV: "production", AUTH_DEV_LOGIN: "true" })).toThrow(
      /AUTH_DEV_LOGIN/,
    );
  });
});
