import { describe, expect, it } from "vitest";
import { buildCsp, createNonce, originOf } from "./csp";

const prod = buildCsp({ nonce: "abc123", isDev: false, blobOrigin: "https://store.example.net" });

describe("buildCsp", () => {
  it("only runs scripts carrying the request nonce", () => {
    expect(prod).toContain("script-src 'self' 'nonce-abc123' 'strict-dynamic'");
    expect(prod).not.toMatch(/script-src[^;]*unsafe-inline/);
  });

  it("never allows eval in production", () => {
    expect(prod).not.toContain("unsafe-eval");
  });

  it("blocks framing, plugins and base-tag hijacking", () => {
    expect(prod).toContain("frame-ancestors 'none'");
    expect(prod).toContain("object-src 'none'");
    expect(prod).toContain("base-uri 'none'");
  });

  it("allows network calls only to ourselves and blob storage", () => {
    expect(prod).toContain("connect-src 'self' https://store.example.net");
  });

  it("shows evidence images and video from blob storage only", () => {
    expect(prod).toContain("img-src 'self' blob: data: https://store.example.net");
    expect(prod).toContain("media-src 'self' blob: https://store.example.net");
    const none = buildCsp({ nonce: "n", isDev: false });
    expect(none).toContain("img-src 'self' blob: data:;");
  });

  it("requires the nonce for stylesheets in production", () => {
    expect(prod).toContain("style-src-elem 'self' 'nonce-abc123'");
  });

  it("relaxes eval and inline styles in development only", () => {
    const dev = buildCsp({ nonce: "n", isDev: true });
    expect(dev).toContain("'unsafe-eval'");
    expect(dev).not.toContain("upgrade-insecure-requests");
    expect(dev).toContain("connect-src 'self'");
  });
});

describe("createNonce", () => {
  it("is different every time", () => {
    expect(createNonce()).not.toBe(createNonce());
  });
});

describe("originOf", () => {
  it("strips paths so the policy can't be widened", () => {
    expect(originOf("http://127.0.0.1:10000/devstoreaccount1")).toBe("http://127.0.0.1:10000");
  });

  it("ignores garbage", () => {
    expect(originOf("not a url")).toBeUndefined();
    expect(originOf(undefined)).toBeUndefined();
  });
});
