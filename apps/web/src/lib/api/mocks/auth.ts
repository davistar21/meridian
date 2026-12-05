import { Role, type LoginRequest, type StaffUser } from "@meridian/core";
import type { z } from "zod";
import { ApiRequestError } from "../client";

/**
 * Stand-ins for Demilade's auth endpoints, for machines without the Postgres
 * container (NEXT_PUBLIC_API_MOCKS=all or =auth.login,auth.me,auth.logout).
 * The real endpoints exist; these only let the UI run without a database.
 * The production server refuses to start with any mock switched on.
 */

/** Non-HttpOnly marker cookie; it means "signed in" only while auth is mocked. */
export const MOCK_SESSION_COOKIE = "meridian_mock_session";

/** Same demo credentials as the seed (docs/setup.md); the code is fixed here. */
export const MOCK_LOGIN = {
  email: "admin@demo.meridian",
  password: "demo-password",
  totp: "123456",
} as const;

export const MOCK_STAFF: StaffUser = {
  id: "00000000-0000-4000-8000-000000000001",
  displayName: "Demo Admin",
  email: MOCK_LOGIN.email,
  role: "admin",
  createdAt: "2026-11-28T09:00:00.000Z",
  disabledAt: null,
};

/**
 * The mock signed-in user. Sign-in sets the cookie to "1" (the admin); tests
 * can set it to a role name, e.g. "vetted_analyst", to act as that role.
 */
export function mockStaffFor(cookieValue: string | undefined): StaffUser | null {
  if (cookieValue === undefined) return null;
  const role = Role.safeParse(cookieValue);
  if (!role.success) return MOCK_STAFF;
  return { ...MOCK_STAFF, role: role.data, displayName: `Demo ${role.data.replace(/_/g, " ")}` };
}

export function mockLogin(body: z.input<typeof LoginRequest>) {
  const ok =
    body.email.trim().toLowerCase() === MOCK_LOGIN.email &&
    body.password === MOCK_LOGIN.password &&
    body.totp === MOCK_LOGIN.totp;
  if (!ok) {
    throw new ApiRequestError("api", "Email, password or code is wrong", {
      code: "unauthenticated",
      status: 401,
    });
  }
  document.cookie = `${MOCK_SESSION_COOKIE}=1; Path=/; SameSite=Lax`;
  return { user: MOCK_STAFF };
}

export function mockLogout() {
  document.cookie = `${MOCK_SESSION_COOKIE}=; Path=/; SameSite=Lax; Max-Age=0`;
  return { ok: true as const };
}
