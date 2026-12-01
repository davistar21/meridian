import "server-only";
import type {
  CreateUserRequest,
  Role,
  StaffCredentials,
  StaffUser,
  UpdateUserRequest,
} from "@meridian/core";
import { and, asc, eq, isNull, ne } from "drizzle-orm";
import type { Db } from "../db/connect";
import { users } from "../db/schema";
import { recordStaffChange } from "../auth/audit";
import { generateStaffCredentials } from "../auth/credentials";
import { hashPassword } from "../auth/password";
import { deleteUserSessions } from "../auth/session";
import { conflict, notFound } from "../http/errors";

interface UserRow {
  id: string;
  email: string;
  displayName: string;
  role: Role;
  createdAt: Date;
  disabledAt: Date | null;
}

const staffColumns = {
  id: users.id,
  email: users.email,
  displayName: users.displayName,
  role: users.role,
  createdAt: users.createdAt,
  disabledAt: users.disabledAt,
};

function toStaffUser(user: UserRow): StaffUser {
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    role: user.role,
    createdAt: user.createdAt.toISOString(),
    disabledAt: user.disabledAt?.toISOString() ?? null,
  };
}

function asRole(role: string): Role {
  return role as Role;
}

function errorCode(err: unknown): unknown {
  if (typeof err !== "object" || err === null) return undefined;
  if ("code" in err) return (err as { code?: unknown }).code;
  const cause = (err as { cause?: unknown }).cause;
  if (typeof cause === "object" && cause !== null && "code" in cause) {
    return (cause as { code?: unknown }).code;
  }
  return undefined;
}

export async function listStaff(db: Db): Promise<StaffUser[]> {
  const rows = await db
    .select(staffColumns)
    .from(users)
    .orderBy(asc(users.createdAt), asc(users.id));
  return rows.map((row) => toStaffUser({ ...row, role: asRole(row.role) }));
}

export interface CreatedStaff {
  user: StaffUser;
  credentials: StaffCredentials;
}

/**
 * Create a staff account and provision its password + TOTP in one step. The
 * plaintext credentials are returned once and never stored; only the argon2id
 * password hash and the TOTP secret are persisted.
 */
export async function createStaff(
  db: Db,
  actorUserId: string,
  input: CreateUserRequest,
): Promise<CreatedStaff> {
  const [existing] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, input.email))
    .limit(1);
  if (existing) throw conflict("A user with that email already exists");

  const credentials = generateStaffCredentials(input.email);
  const passwordHash = await hashPassword(credentials.password);

  let inserted: UserRow;
  try {
    const [row] = await db
      .insert(users)
      .values({
        email: input.email,
        displayName: input.displayName,
        role: input.role,
        passwordHash,
        totpSecret: credentials.totpSecret,
      })
      .returning(staffColumns);
    if (!row) throw new Error("insert returned no row");
    inserted = { ...row, role: asRole(row.role) };
  } catch (err) {
    if (errorCode(err) === "23505") throw conflict("A user with that email already exists");
    throw err;
  }

  await recordStaffChange({
    actorUserId,
    targetUserId: inserted.id,
    action: "create_user",
    after: { role: inserted.role, disabled: false },
  });

  return { user: toStaffUser(inserted), credentials };
}

/**
 * Role change or enable/disable. Guards keep an admin from locking themselves
 * out or removing the last enabled admin. Disabling revokes sessions at once.
 */
export async function updateStaff(
  db: Db,
  actorUserId: string,
  targetId: string,
  input: UpdateUserRequest,
): Promise<StaffUser> {
  const [currentRow] = await db
    .select(staffColumns)
    .from(users)
    .where(eq(users.id, targetId))
    .limit(1);
  if (!currentRow) throw notFound("User");
  const current: UserRow = { ...currentRow, role: asRole(currentRow.role) };

  const currentDisabled = current.disabledAt !== null;
  const nextRole = input.role ?? current.role;
  const nextDisabled = input.disabled ?? currentDisabled;
  const enabledAdmin = current.role === "admin" && !currentDisabled;

  if (targetId === actorUserId && nextDisabled) {
    throw conflict("You cannot disable your own account");
  }
  if (targetId === actorUserId && nextRole !== "admin") {
    throw conflict("You cannot remove your own admin role");
  }
  if (enabledAdmin && (nextRole !== "admin" || nextDisabled)) {
    const [otherAdmin] = await db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.role, "admin"), isNull(users.disabledAt), ne(users.id, targetId)))
      .limit(1);
    if (!otherAdmin) throw conflict("At least one enabled admin is required");
  }

  const patch: { role?: Role; disabledAt?: Date | null } = {};
  if (input.role !== undefined && input.role !== current.role) patch.role = input.role;
  if (input.disabled !== undefined && input.disabled !== currentDisabled) {
    patch.disabledAt = input.disabled ? new Date() : null;
  }

  let updated = current;
  if (patch.role !== undefined || patch.disabledAt !== undefined) {
    const [row] = await db
      .update(users)
      .set(patch)
      .where(eq(users.id, targetId))
      .returning(staffColumns);
    if (!row) throw notFound("User");
    updated = { ...row, role: asRole(row.role) };
    if (nextDisabled) await deleteUserSessions(db, targetId);
    await recordStaffChange({
      actorUserId,
      targetUserId: targetId,
      action: "update_user",
      before: { role: current.role, disabled: currentDisabled },
      after: { role: updated.role, disabled: updated.disabledAt !== null },
    });
  }

  return toStaffUser(updated);
}
