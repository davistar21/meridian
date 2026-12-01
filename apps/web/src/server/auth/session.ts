import "server-only";
import { createHash, randomBytes } from "node:crypto";
import type { Role } from "@meridian/core";
import { and, eq, isNull } from "drizzle-orm";
import type { Db } from "../db/connect";
import { sessions, users } from "../db/schema";
import { env } from "../env";
import { forbidden, unauthenticated } from "../http/errors";

export interface Session {
  userId: string;
  displayName: string;
  role: Role;
}

export interface IssuedSession {
  token: string;
  cookie: string;
  expiresAt: Date;
}

/** Opaque session token cookie. The database stores only its SHA-256 hash. */
export const SESSION_COOKIE = "meridian_session";
export const DEV_SESSION_COOKIE = "meridian_dev_user";
export const SESSION_ABSOLUTE_SECONDS = 12 * 60 * 60;
export const SESSION_IDLE_SECONDS = 60 * 60;
const TOUCH_INTERVAL_MS = 60_000;

function readCookie(req: Request, name: string): string | undefined {
  const header = req.headers.get("cookie");
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return decodeURIComponent(v.join("="));
  }
  return undefined;
}

export function hashSessionToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function secureFlag(): string {
  return env().NODE_ENV === "production" ? "; Secure" : "";
}

export function sessionCookie(token: string): string {
  return [
    `${SESSION_COOKIE}=${encodeURIComponent(token)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${SESSION_ABSOLUTE_SECONDS}${secureFlag()}`,
  ].join("; ");
}

export function clearSessionCookie(): string {
  return [`${SESSION_COOKIE}=`, "Path=/", "HttpOnly", "SameSite=Lax", "Max-Age=0"].join("; ");
}

export function devSessionCookie(userId: string): string {
  return [
    `${DEV_SESSION_COOKIE}=${encodeURIComponent(userId)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${userId ? SESSION_ABSOLUTE_SECONDS : 0}`,
  ].join("; ");
}

/** Create a session row and return the raw token for the Set-Cookie header. */
export async function createSession(
  db: Db,
  userId: string,
  now: Date = new Date(),
): Promise<IssuedSession> {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(now.getTime() + SESSION_ABSOLUTE_SECONDS * 1000);
  await db.insert(sessions).values({
    userId,
    tokenHash: hashSessionToken(token),
    createdAt: now,
    lastSeenAt: now,
    expiresAt,
  });
  return { token, cookie: sessionCookie(token), expiresAt };
}

/**
 * Resolve a raw cookie token. Absolute expiry wins regardless of activity;
 * idle expiry is one hour since the last request. Expired or disabled
 * sessions are deleted while we're here.
 */
export async function readSession(
  db: Db,
  token: string,
  now: Date = new Date(),
): Promise<Session | null> {
  const [row] = await db
    .select({
      sessionId: sessions.id,
      lastSeenAt: sessions.lastSeenAt,
      expiresAt: sessions.expiresAt,
      userId: users.id,
      displayName: users.displayName,
      role: users.role,
      disabledAt: users.disabledAt,
    })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(eq(sessions.tokenHash, hashSessionToken(token)))
    .limit(1);

  if (!row) return null;

  const nowMs = now.getTime();
  const idleDeadline = row.lastSeenAt.getTime() + SESSION_IDLE_SECONDS * 1000;
  if (row.expiresAt.getTime() <= nowMs || idleDeadline <= nowMs || row.disabledAt !== null) {
    await db.delete(sessions).where(eq(sessions.id, row.sessionId));
    return null;
  }

  // Don't write on every request; one touch per minute is enough for idle expiry.
  if (nowMs - row.lastSeenAt.getTime() >= TOUCH_INTERVAL_MS) {
    await db.update(sessions).set({ lastSeenAt: now }).where(eq(sessions.id, row.sessionId));
  }

  return { userId: row.userId, displayName: row.displayName, role: row.role as Role };
}

export async function deleteSession(db: Db, token: string): Promise<void> {
  await db.delete(sessions).where(eq(sessions.tokenHash, hashSessionToken(token)));
}

/** Disabling an account revokes every session immediately, not on next use. */
export async function deleteUserSessions(db: Db, userId: string): Promise<void> {
  await db.delete(sessions).where(eq(sessions.userId, userId));
}

export function readSessionToken(req: Request): string | undefined {
  return readCookie(req, SESSION_COOKIE);
}

/**
 * AUTH SEAM. Every staff endpoint gets its user from here.
 *
 * Real sessions first. When AUTH_DEV_LOGIN is true (development and tests
 * only), a cookie set by /api/dev/login is accepted so frontend work can act
 * as any seeded role. A present-but-invalid session cookie does not fall back
 * to the dev cookie.
 */
export async function getSession(req: Request, db: Db): Promise<Session | null> {
  const token = readSessionToken(req);
  if (token) return readSession(db, token);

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
