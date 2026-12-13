import { ErrorEnvelope, LoginResponse, MeResponse } from "@meridian/core";
import { beforeEach, describe, expect, it } from "vitest";
import { resetLoginRateLimits } from "@/server/auth/rate-limit";
import { totpCode } from "@/server/auth/totp";
import { DEMO_EMAILS, DEMO_PASSWORD, DEMO_TOTP_SECRET } from "@/server/db/seed/synthetic";
import { noParams, requestAs } from "../../../../../test/helpers";
import { POST as logout } from "../logout/route";
import { GET as me } from "../me/route";
import { POST } from "./route";

function login(body: unknown, headers: Record<string, string> = {}) {
  return requestAs(null, "/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}

function credentials(email: string = DEMO_EMAILS.vetted_analyst) {
  return { email, password: DEMO_PASSWORD, totp: totpCode(DEMO_TOTP_SECRET) };
}

function sessionCookie(res: Response): string {
  const cookie = res.headers.getSetCookie().find((c) => c.startsWith("meridian_session="));
  if (!cookie) throw new Error("no session cookie");
  return cookie;
}

describe("POST /api/auth/login", () => {
  beforeEach(resetLoginRateLimits);

  it("signs in a user and issues an opaque session cookie", async () => {
    const res = await POST(login(credentials()), noParams);
    expect(res.status).toBe(200);
    expect(res.headers.get("x-meridian-mock")).toBeNull();

    const body = LoginResponse.parse(await res.json());
    expect(body.user.role).toBe("vetted_analyst");
    expect(body.user.email).toBe(DEMO_EMAILS.vetted_analyst);

    const cookie = sessionCookie(res);
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Lax");
    expect(cookie).toContain("Max-Age=43200");
    expect(cookie).not.toContain("meridian.test");
  });

  it("normalizes the email", async () => {
    const res = await POST(login(credentials("  AISHA.BELLO@MERIDIAN.TEST  ")), noParams);
    expect(res.status).toBe(200);
    expect(LoginResponse.parse(await res.json()).user.role).toBe("vetted_analyst");
  });

  it("returns the same 401 for an unknown email and a wrong password", async () => {
    const unknown = await POST(
      login({
        email: "nobody@meridian.test",
        password: DEMO_PASSWORD,
        totp: totpCode(DEMO_TOTP_SECRET),
      }),
      noParams,
    );
    const wrong = await POST(
      login({
        email: DEMO_EMAILS.vetted_analyst,
        password: "wrong-password",
        totp: totpCode(DEMO_TOTP_SECRET),
      }),
      noParams,
    );
    expect(unknown.status).toBe(401);
    expect(wrong.status).toBe(401);
    const unknownBody = ErrorEnvelope.parse(await unknown.json());
    const wrongBody = ErrorEnvelope.parse(await wrong.json());
    expect(unknownBody.error.code).toBe(wrongBody.error.code);
    expect(unknownBody.error.message).toBe(wrongBody.error.message);
  });

  it("requires a valid TOTP", async () => {
    const current = totpCode(DEMO_TOTP_SECRET);
    const wrongCode = current === "000000" ? "000001" : "000000";
    const missing = await POST(
      login({ email: DEMO_EMAILS.vetted_analyst, password: DEMO_PASSWORD }),
      noParams,
    );
    const wrong = await POST(
      login({ email: DEMO_EMAILS.vetted_analyst, password: DEMO_PASSWORD, totp: wrongCode }),
      noParams,
    );
    expect(missing.status).toBe(401);
    expect(wrong.status).toBe(401);
  });

  it("rejects malformed input before touching credentials", async () => {
    expect(
      (await POST(login({ email: "not-an-email", password: DEMO_PASSWORD }), noParams)).status,
    ).toBe(400);
    expect(
      (await POST(login({ email: DEMO_EMAILS.admin, password: "short" }), noParams)).status,
    ).toBe(400);
    expect(
      (
        await POST(
          login({ email: DEMO_EMAILS.admin, password: DEMO_PASSWORD, totp: "12345" }),
          noParams,
        )
      ).status,
    ).toBe(400);
  });

  it("keeps the session usable until logout", async () => {
    const loginRes = await POST(login(credentials()), noParams);
    const cookie = sessionCookie(loginRes).split(";")[0];
    if (!cookie) throw new Error("no cookie pair");

    const before = await me(requestAs(null, "/api/auth/me", { headers: { cookie } }), noParams);
    expect(before.status).toBe(200);
    expect(MeResponse.parse(await before.json()).user.role).toBe("vetted_analyst");

    const out = await logout(
      requestAs(null, "/api/auth/logout", { method: "POST", headers: { cookie } }),
      noParams,
    );
    expect(out.status).toBe(200);

    const after = await me(requestAs(null, "/api/auth/me", { headers: { cookie } }), noParams);
    expect(after.status).toBe(401);
  });

  it("rate-limits repeated failures for one email", async () => {
    const email = "nobody@meridian.test";
    for (let i = 0; i < 5; i++) {
      const res = await POST(login(credentials(email)), noParams);
      expect(res.status).toBe(401);
    }
    const blocked = await POST(login(credentials(email)), noParams);
    expect(blocked.status).toBe(429);
  });

  it("rejects cross-origin sign-in attempts", async () => {
    const res = await POST(login(credentials(), { origin: "https://evil.example" }), noParams);
    expect(res.status).toBe(403);
  });
});
