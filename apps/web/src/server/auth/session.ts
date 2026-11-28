import "server-only";
import type { Role } from "@meridian/core";
import { and, eq, isNull } from "drizzle-orm";
import type { Db } from "../db/connect";
import { users } from "../db/schema";
import { env } from "../env";
import { forbidden, unauthenticated } from "../http/errors";

export interface Session {
  userId: string;
  displayName: string;
  role: Role;
}

export const DEV_SESSION_COOKIE = "meridian_dev_user";

function readCookie(req: Request, name: string): string | undefined {
  const header = req.headers.get("cookie");
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return decodeURIComponent(v.join("="));
  }
  return undefined;
}

/**
 * AUTH SEAM. Every staff endpoint gets its user from here.
 *
 * Today: a development-only implementation that trusts a cookie set by
 * /api/dev/login. It is refused when AUTH_DEV_LOGIN is false, and env()
 * refuses AUTH_DEV_LOGIN in production.
 *
 * TODO(backend): replace with real staff auth (sessions in Postgres,
 * passkeys or password + TOTP). Keep this function's signature.
 */
export async function getSession(req: Request, db: Db): Promise<Session | null> {
  if (!env().AUTH_DEV_LOGIN) return null;
  const userId = readCookie(req, DEV_SESSION_COOKIE);
  if (!userId || !/^[0-9a-f-]{36}$/i.test(userId)) return null;
  const [user] = await db
    .select({ userId: users.id, displayName: users.displayName, role: users.role })
    .from(users)
    .where(and(eq(users.id, userId), isNull(users.disabledAt)));
  return user ? { ...user, role: user.role as Role } : null;
}

/** Throws 401 if signed out, 403 if the role isn't allowed. */
export async function requireRole(req: Request, db: Db, roles: readonly Role[]): Promise<Session> {
  const session = await getSession(req, db);
  if (!session) throw unauthenticated();
  if (!roles.includes(session.role)) throw forbidden();
  return session;
}

/** Any signed-in staff member. */
export const STAFF: readonly Role[] = [
  "volunteer",
  "vetted_analyst",
  "legal",
  "accreditation_officer",
  "admin",
];
