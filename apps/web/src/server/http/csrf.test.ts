import { describe, expect, it } from "vitest";
import { assertSameOrigin } from "./csrf";

const url = "http://localhost/api/users";

function request(method: string, headers: Record<string, string> = {}) {
  return new Request(url, { method, headers });
}

describe("assertSameOrigin", () => {
  it("ignores safe methods", () => {
    expect(() =>
      assertSameOrigin(request("GET", { origin: "https://evil.example" })),
    ).not.toThrow();
  });

  it("allows state-changing requests without browser headers", () => {
    expect(() => assertSameOrigin(request("POST"))).not.toThrow();
  });

  it("allows a matching origin", () => {
    expect(() => assertSameOrigin(request("POST", { origin: "http://localhost" }))).not.toThrow();
  });

  it("rejects a cross-origin request", () => {
    expect(() => assertSameOrigin(request("POST", { origin: "https://evil.example" }))).toThrow();
  });

  // What the container sees behind Caddy: its own address in the URL.
  const proxied = (origin: string) =>
    new Request("http://0.0.0.0:3000/api/users", {
      method: "POST",
      headers: { origin, host: "meridian.example", "x-forwarded-proto": "https" },
    });

  it("allows our own site behind the HTTPS proxy", () => {
    expect(() => assertSameOrigin(proxied("https://meridian.example"))).not.toThrow();
  });

  it.each([
    "https://evil.example",
    "http://meridian.example",
    "https://meridian.example:8443",
    "https://meridian.example.evil.example",
    "http://0.0.0.0:3000",
    "null",
  ])("rejects %s behind the proxy", (origin) => {
    expect(() => assertSameOrigin(proxied(origin))).toThrow();
  });

  it("rejects a malformed origin", () => {
    expect(() => assertSameOrigin(request("POST", { origin: "not a url" }))).toThrow();
  });

  it("rejects a cross-site fetch even without Origin", () => {
    expect(() => assertSameOrigin(request("PATCH", { "sec-fetch-site": "cross-site" }))).toThrow();
  });

  it("allows same-origin and direct fetches", () => {
    expect(() =>
      assertSameOrigin(request("PATCH", { "sec-fetch-site": "same-origin" })),
    ).not.toThrow();
    expect(() => assertSameOrigin(request("PATCH", { "sec-fetch-site": "none" }))).not.toThrow();
  });
});
