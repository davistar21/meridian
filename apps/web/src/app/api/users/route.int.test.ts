import { randomUUID } from "node:crypto";
import { CreateUserResponse, ListUsersResponse } from "@meridian/core";
import { eq, like } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { recordStaffChange } from "@/server/auth/audit";
import { resetLoginRateLimits } from "@/server/auth/rate-limit";
import { totpCode } from "@/server/auth/totp";
import { users } from "@/server/db/schema";
import { DEMO_USERS } from "@/server/db/seed/synthetic";
import { noParams, requestAs, testDb } from "../../../../test/helpers";
import { POST as login } from "../auth/login/route";
import { GET, POST } from "./route";

vi.mock("@/server/auth/audit", () => ({ recordStaffChange: vi.fn() }));

const ADMIN = DEMO_USERS.find((u) => u.role === "admin")?.id ?? "";
const ANALYST = DEMO_USERS.find((u) => u.role === "vetted_analyst")?.id ?? "";
const TEST_EMAIL_PATTERN = "%@users.test";

function uniqueEmail(label = "user") {
  return `${label}-${randomUUID()}@users.test`;
}

async function cleanup() {
  await testDb().delete(users).where(like(users.email, TEST_EMAIL_PATTERN));
  await testDb().update(users).set({ role: "admin", disabledAt: null }).where(eq(users.id, ADMIN));
  await testDb()
    .update(users)
    .set({ role: "vetted_analyst", disabledAt: null })
    .where(eq(users.id, ANALYST));
}

function create(body: unknown) {
  return requestAs("admin", "/api/users", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

function loginAs(email: string, password: string, totp: string) {
  return login(
    requestAs(null, "/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, password, totp }),
    }),
    noParams,
  );
}

describe("GET /api/users", () => {
  beforeEach(async () => {
    resetLoginRateLimits();
    await cleanup();
    vi.mocked(recordStaffChange).mockClear();
  });
  afterEach(cleanup);

  it("lists the seeded roles for an admin without the mock header", async () => {
    const res = await GET(requestAs("admin", "/api/users"), noParams);
    expect(res.status).toBe(200);
    expect(res.headers.get("x-meridian-mock")).toBeNull();
    const body = ListUsersResponse.parse(await res.json());
    const roles = new Set(body.items.map((u) => u.role));
    for (const role of [
      "admin",
      "accreditation_officer",
      "vetted_analyst",
      "volunteer",
      "legal",
    ] as const) {
      expect(roles.has(role)).toBe(true);
    }
  });

  it("forbids non-admins", async () => {
    const res = await GET(requestAs("vetted_analyst", "/api/users"), noParams);
    expect(res.status).toBe(403);
  });

  it("rejects signed-out requests", async () => {
    const res = await GET(requestAs(null, "/api/users"), noParams);
    expect(res.status).toBe(401);
  });
});

describe("POST /api/users", () => {
  beforeEach(async () => {
    resetLoginRateLimits();
    await cleanup();
    vi.mocked(recordStaffChange).mockClear();
  });
  afterEach(cleanup);

  it("creates a real account whose credentials can sign in", async () => {
    const email = uniqueEmail("new.analyst");
    const created = await POST(
      create({ displayName: "Demo New Analyst", email, role: "vetted_analyst" }),
      noParams,
    );
    expect(created.status).toBe(201);
    const body = CreateUserResponse.parse(await created.json());
    expect(body.user.email).toBe(email);
    expect(body.credentials.password.length).toBeGreaterThanOrEqual(16);
    expect(body.credentials.otpauthUrl.startsWith("otpauth://totp/")).toBe(true);
    expect(vi.mocked(recordStaffChange)).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "create_user",
        targetUserId: body.user.id,
        after: { role: "vetted_analyst", disabled: false },
      }),
    );

    const signedIn = await loginAs(
      email,
      body.credentials.password,
      totpCode(body.credentials.totpSecret),
    );
    expect(signedIn.status).toBe(200);

    const listed = await GET(requestAs("admin", "/api/users"), noParams);
    const users = ListUsersResponse.parse(await listed.json()).items;
    expect(users.some((u) => u.id === body.user.id)).toBe(true);
  });

  it("normalizes the email", async () => {
    const email = uniqueEmail("Mixed.Case");
    const created = await POST(
      create({
        displayName: "  Mixed Case  ",
        email: `  ${email.toUpperCase()} `,
        role: "volunteer",
      }),
      noParams,
    );
    const body = CreateUserResponse.parse(await created.json());
    expect(body.user.email).toBe(email.toLowerCase());
    expect(body.user.displayName).toBe("Mixed Case");
  });

  it("returns 409 for a duplicate email", async () => {
    const email = uniqueEmail("duplicate");
    const first = await POST(create({ displayName: "First", email, role: "volunteer" }), noParams);
    expect(first.status).toBe(201);

    const second = await POST(
      create({ displayName: "Second", email, role: "volunteer" }),
      noParams,
    );
    expect(second.status).toBe(409);
  });

  it("returns 400 for an invalid role", async () => {
    const res = await POST(
      create({ displayName: "Bad Role", email: uniqueEmail("bad.role"), role: "observer" }),
      noParams,
    );
    expect(res.status).toBe(400);
  });

  it("forbids non-admins", async () => {
    const res = await POST(
      requestAs("vetted_analyst", "/api/users", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          displayName: "Nope",
          email: uniqueEmail("nope"),
          role: "volunteer",
        }),
      }),
      noParams,
    );
    expect(res.status).toBe(403);
  });
});
