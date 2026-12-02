import { describe, expect, it } from "vitest";
import { assertNoProductionMocks } from "./production-guard";

describe("assertNoProductionMocks", () => {
  it("refuses mocks on a production server", () => {
    expect(() =>
      assertNoProductionMocks({ NODE_ENV: "production", NEXT_PUBLIC_API_MOCKS: "noah" }),
    ).toThrow(/production server/);
  });

  it("allows mocks in development, and none in production", () => {
    expect(() =>
      assertNoProductionMocks({ NODE_ENV: "development", NEXT_PUBLIC_API_MOCKS: "all" }),
    ).not.toThrow();
    expect(() =>
      assertNoProductionMocks({ NODE_ENV: "production", NEXT_PUBLIC_API_MOCKS: "none" }),
    ).not.toThrow();
  });

  it("allows an explicit staging or demo override", () => {
    expect(() =>
      assertNoProductionMocks({
        NODE_ENV: "production",
        NEXT_PUBLIC_API_MOCKS: "noah",
        ALLOW_MOCKS_IN_PRODUCTION: "true",
      }),
    ).not.toThrow();
  });
});
