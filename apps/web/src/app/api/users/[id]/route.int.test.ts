import { randomUUID } from "node:crypto";
import { CreateUserResponse, UpdateUserResponse } from "@meridian/core";
import { eq, like } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { recordStaffChange } from "@/server/auth/audit";
import { resetLoginRateLimits } from "@/server/auth/rate-limit";
import { totpCode } from "@/server/auth/totp";
import { users } from "@/server/db/schema";
import { DEMO_USERS } from "@/server/db/seed/synthetic";
import { noParams, requestAs, testDb } from "../../../../../test/helpers";
import { POST as login } from "../../auth/login/route";
import { GET as me } from "../../auth/me/route";
import { POST as createRoute } from "../route";
import { PATCH } from "./route";

vi.mock("@/server/auth/audit", () => ({ recordStaffChange: vi.fn() }));

const ADMIN = DEMO_USERS.find((u) => u.role === "admin")?.id ?? "";
const ANALYST = DEMO_USERS.find((u) => u.role === "vetted_analyst")?.id ?? "";
const TEST_EMAIL_PATTERN = "%@users.test";

const params = (id: string) => ({ params: Promise.resolve({ id }) });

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

function createUser(role: "volunteer" | "vetted_analyst" | "admin" = "volunteer") {
  return createRoute(
    requestAs("admin", "/api/users", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        displayName: "Test Staff",
        email: uniqueEmail(role),
        role,
      }),
    }),
    noParams,
  );
}

async function makeUser(role: "volunteer" | "vetted_analyst" | "admin" = "volunteer") {
  const res = await createUser(role);
  expect(res.status).toBe(201);
  return CreateUserResponse.parse(await res.json());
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

function patch(body: unknown, id = ADMIN, role: "admin" | "vetted_analyst" = "admin") {
  return requestAs(role, `/api/users/${id}`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("PATCH /api/users/:id", () => {
  beforeEach(async () => {
    resetLoginRateLimits();
    await cleanup();
    vi.mocked(recordStaffChange).mockClear();
  });
  afterEach(cleanup);

  it("changes a role and records the before/after", async () => {
    const { user } = await makeUser("volunteer");
    const res = await PATCH(patch({ role: "legal" }, user.id), params(user.id));
    expect(res.status).toBe(200);
    expect(UpdateUserResponse.parse(await res.json()).user.role).toBe("legal");
    expect(vi.mocked(recordStaffChange)).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "update_user",
        targetUserId: user.id,
        before: { role: "volunteer", disabled: false },
        after: { role: "legal", disabled: false },
      }),
    );
  });

  it("disables and re-enables a user", async () => {
    const { user } = await makeUser();
    const disabled = await PATCH(patch({ disabled: true }, user.id), params(user.id));
    expect(UpdateUserResponse.parse(await disabled.json()).user.disabledAt).toBeTruthy();

    const enabled = await PATCH(patch({ disabled: false }, user.id), params(user.id));
    expect(UpdateUserResponse.parse(await enabled.json()).user.disabledAt).toBeNull();
  });

  it("revokes the user's sessions when disabled", async () => {
    const { user, credentials } = await makeUser();
    const signedIn = await loginAs(
      user.email,
      credentials.password,
      totpCode(credentials.totpSecret),
    );
    expect(signedIn.status).toBe(200);
    const cookie = signedIn.headers
      .getSetCookie()
      .find((c) => c.startsWith("meridian_session="))
      ?.split(";")[0];
    if (!cookie) throw new Error("no session cookie");

    const before = await me(requestAs(null, "/api/auth/me", { headers: { cookie } }), noParams);
    expect(before.status).toBe(200);

    const disabled = await PATCH(patch({ disabled: true }, user.id), params(user.id));
    expect(disabled.status).toBe(200);

    const after = await me(requestAs(null, "/api/auth/me", { headers: { cookie } }), noParams);
    expect(after.status).toBe(401);
  });

  it("treats an unchanged role as a no-op and does not audit it", async () => {
    const { user } = await makeUser("volunteer");
    const res = await PATCH(patch({ role: "volunteer" }, user.id), params(user.id));
    expect(res.status).toBe(200);
    expect(vi.mocked(recordStaffChange)).not.toHaveBeenCalledWith(
      expect.objectContaining({ action: "update_user" }),
    );
  });

  it("stops an admin disabling their own account", async () => {
    const res = await PATCH(patch({ disabled: true }, ADMIN), params(ADMIN));
    expect(res.status).toBe(409);
    const [row] = await testDb()
      .select({ disabledAt: users.disabledAt })
      .from(users)
      .where(eq(users.id, ADMIN));
    expect(row?.disabledAt).toBeNull();
  });

  it("stops an admin removing their own admin role", async () => {
    const res = await PATCH(patch({ role: "legal" }, ADMIN), params(ADMIN));
    expect(res.status).toBe(409);
    const [row] = await testDb()
      .select({ role: users.role })
      .from(users)
      .where(eq(users.id, ADMIN));
    expect(row?.role).toBe("admin");
  });

  it("returns 404 for an unknown user", async () => {
    const id = "11111111-1111-4111-8111-111111111111";
    const res = await PATCH(patch({ role: "legal" }, id), params(id));
    expect(res.status).toBe(404);
  });

  it("returns 400 when no change is supplied", async () => {
    const res = await PATCH(patch({}, ADMIN), params(ADMIN));
    expect(res.status).toBe(400);
  });

  it("forbids non-admins", async () => {
    const res = await PATCH(patch({ role: "admin" }, ADMIN, "vetted_analyst"), params(ADMIN));
    expect(res.status).toBe(403);
  });
});
