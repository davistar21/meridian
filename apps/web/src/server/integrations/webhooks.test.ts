import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { checkUrl } = await import("./webhooks");

describe("checkUrl", () => {
  it("allows a local receiver while developing", () => {
    expect(() => checkUrl("http://localhost:4000/hook", false)).not.toThrow();
  });

  it("deployed, wants https to a public host", () => {
    expect(() => checkUrl("https://partner.example/hook", true)).not.toThrow();
    expect(() => checkUrl("http://partner.example/hook", true)).toThrow(/https/);
    for (const host of [
      "localhost",
      "127.0.0.1",
      "10.0.0.4",
      "192.168.1.9",
      "172.20.0.1",
      "[::1]",
    ]) {
      expect(() => checkUrl(`https://${host}/hook`, true)).toThrow(/public/);
    }
  });
});
