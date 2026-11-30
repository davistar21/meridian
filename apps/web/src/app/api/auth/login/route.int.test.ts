import { LoginResponse } from "@meridian/core";
import { describe, expect, it } from "vitest";
import { noParams, requestAs } from "../../../../../test/helpers";
import { POST } from "./route";

function login(body: unknown) {
  return requestAs(null, "/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("POST /api/auth/login", () => {
  it("signs in a demo staff user and issues a session cookie", async () => {
    const res = await POST(
      login({ email: "analyst@demo.meridian", password: "demo-password" }),
      noParams,
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("x-meridian-mock")).toBe("1");
    const body = LoginResponse.parse(await res.json());
    expect(body.user.role).toBe("vetted_analyst");
    expect(body.user.email).toBe("analyst@demo.meridian");
    const cookie = res.headers.get("set-cookie") ?? "";
    expect(cookie).toContain("meridian_dev_user=");
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Lax");
  });

  it("maps each demo email to its role", async () => {
    const res = await POST(
      login({ email: "legal@demo.meridian", password: "demo-password" }),
      noParams,
    );
    expect(LoginResponse.parse(await res.json()).user.role).toBe("legal");
  });

  it("returns 401 for an unknown email without saying why", async () => {
    const res = await POST(
      login({ email: "nobody@demo.meridian", password: "demo-password" }),
      noParams,
    );
    expect(res.status).toBe(401);
  });

  it("returns 400 for a malformed email or short password", async () => {
    expect(
      (await POST(login({ email: "not-an-email", password: "demo-password" }), noParams)).status,
    ).toBe(400);
    expect(
      (await POST(login({ email: "analyst@demo.meridian", password: "short" }), noParams)).status,
    ).toBe(400);
  });
});
