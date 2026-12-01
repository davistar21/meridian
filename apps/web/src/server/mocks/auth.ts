import "server-only";
import type { LoginRequest, StaffUser } from "@meridian/core";
import { DEV_SESSION_COOKIE, type Session } from "../auth/session";
import { ApiError } from "../http/errors";
import { findStaffByEmail, findStaffById } from "./users";

const SESSION_SECONDS = 12 * 60 * 60;

function cookie(value: string, maxAge: number): string {
  return [
    `${DEV_SESSION_COOKIE}=${encodeURIComponent(value)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${maxAge}`,
  ].join("; ");
}

/**
 * Mock sign-in: any password of 8+ characters is accepted, and the email picks
 * the demo role (analyst@demo.meridian, legal@demo.meridian, …). It issues the
 * existing dev cookie so the rest of the API works unchanged. Real password +
 * TOTP/passkeys replaces this by 3 Dec without touching callers.
 */
export function loginMock(input: LoginRequest): { user: StaffUser; setCookie: string } {
  const user = findStaffByEmail(input.email);
  if (!user || user.disabledAt) {
    // Same message for unknown email and disabled account: no account enumeration.
    throw new ApiError("unauthenticated", "Email or password is wrong");
  }
  return { user, setCookie: cookie(user.id, SESSION_SECONDS) };
}

export function logoutMock(): string {
  return cookie("", 0);
}

/** Build the contract user for a dev session, even if the row isn't a fixture. */
export function staffFromSession(session: Session): StaffUser {
  return (
    findStaffById(session.userId) ?? {
      id: session.userId,
      displayName: session.displayName,
      email: `${session.role}@demo.meridian`,
      role: session.role,
      createdAt: "2026-11-20T08:00:00Z",
      disabledAt: null,
    }
  );
}
