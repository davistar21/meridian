import { describe, expect, it } from "vitest";
import { hashPassword, verifyPassword } from "./password";

describe("password hashing", () => {
  it("verifies the right password and rejects a wrong one", async () => {
    const hash = await hashPassword("correct horse battery staple");
    expect(hash.startsWith("$argon2id$")).toBe(true);
    expect(await verifyPassword(hash, "correct horse battery staple")).toBe(true);
    expect(await verifyPassword(hash, "correct horse battery stapl")).toBe(false);
  });

  it("salts every hash", async () => {
    const [a, b] = await Promise.all([
      hashPassword("demo-password"),
      hashPassword("demo-password"),
    ]);
    expect(a).not.toBe(b);
  });

  it("treats a malformed hash as a failed login", async () => {
    expect(await verifyPassword("not-a-hash", "demo-password")).toBe(false);
    expect(await verifyPassword("", "demo-password")).toBe(false);
  });
});
