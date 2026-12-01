import "server-only";
import type { LoginRequest, Role, StaffUser } from "@meridian/core";
import { eq } from "drizzle-orm";
import type { Db } from "../db/connect";
import { users } from "../db/schema";
import { ApiError } from "../http/errors";
import { verifyPassword } from "./password";
import { checkLoginRateLimit, clearLoginFailures, recordLoginFailure } from "./rate-limit";
import { createSession, deleteSession } from "./session";
import { verifyTotp } from "./totp";

/**
 * A real argon2id hash of a value nobody knows. Unknown emails still pay the
 * verification cost, so response timing does not reveal which accounts exist.
 */
const DUMMY_PASSWORD_HASH =
  "$argon2id$v=19$m=19456,t=2,p=1$lswfz7Cg6n4P0/bSckOuow$ggxUoROLi8K8fCc7Q7GYlSVpwD8Mtwxax15YAGj53Q8";

interface LoginUser {
  id: string;
  email: string;
  displayName: string;
  role: Role;
  passwordHash: string;
  totpSecret: string;
  createdAt: Date;
  disabledAt: Date | null;
}

function toStaffUser(user: LoginUser): StaffUser {
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    role: user.role,
    createdAt: user.createdAt.toISOString(),
    disabledAt: user.disabledAt?.toISOString() ?? null,
  };
}

async function findLoginUser(db: Db, email: string): Promise<LoginUser | undefined> {
  const [user] = await db
    .select({
      id: users.id,
      email: users.email,
      displayName: users.displayName,
      role: users.role,
      passwordHash: users.passwordHash,
      totpSecret: users.totpSecret,
      createdAt: users.createdAt,
      disabledAt: users.disabledAt,
    })
    .from(users)
    .where(eq(users.email, email))
    .limit(1);
  return user ? { ...user, role: user.role as Role } : undefined;
}

export async function staffById(db: Db, id: string): Promise<StaffUser | null> {
  const [user] = await db
    .select({
      id: users.id,
      email: users.email,
      displayName: users.displayName,
      role: users.role,
      createdAt: users.createdAt,
      disabledAt: users.disabledAt,
    })
    .from(users)
    .where(eq(users.id, id))
    .limit(1);
  if (!user) return null;
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    role: user.role as Role,
    createdAt: user.createdAt.toISOString(),
    disabledAt: user.disabledAt?.toISOString() ?? null,
  };
}

export interface LoginResult {
  user: StaffUser;
  cookie: string;
}

/**
 * Sign in with email + password + TOTP. Every failure (unknown email, disabled
 * account, wrong password, missing/wrong code) returns the same 401 message so
 * an attacker cannot enumerate staff. Failures are rate-limited by email.
 */
export async function login(
  db: Db,
  input: LoginRequest,
  now: Date = new Date(),
): Promise<LoginResult> {
  const email = input.email.trim().toLowerCase();
  const rate = checkLoginRateLimit(email, now.getTime());
  if (!rate.allowed) {
    throw new ApiError("rate_limited", "Too many sign-in attempts. Try again later.", {
      retryAfterSeconds: rate.retryAfterSeconds,
    });
  }

  const user = await findLoginUser(db, email);
  const passwordOk = await verifyPassword(
    user?.passwordHash ?? DUMMY_PASSWORD_HASH,
    input.password,
  );
  const totpOk = Boolean(
    user && input.totp && verifyTotp(user.totpSecret, input.totp, now.getTime()),
  );

  if (!user || user.disabledAt || !passwordOk || !totpOk) {
    recordLoginFailure(email, now.getTime());
    throw new ApiError("unauthenticated", "Email, password or code is wrong");
  }

  clearLoginFailures(email);
  const issued = await createSession(db, user.id, now);
  return { user: toStaffUser(user), cookie: issued.cookie };
}

export async function logout(db: Db, token: string | undefined): Promise<void> {
  if (token) await deleteSession(db, token);
}
