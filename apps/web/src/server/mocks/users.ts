import "server-only";
import { randomUUID } from "node:crypto";
import type { CreateUserRequest, StaffUser, UpdateUserRequest } from "@meridian/core";
import { conflict, notFound } from "../http/errors";
import { demoStaff } from "./fixtures";

/**
 * In-memory staff fixture store. Created users and role changes live for the
 * life of the dev server so the admin screen behaves plausibly; nothing is
 * persisted and nothing here is real people's data. Replaced by the users
 * table plus recordAccess() once Noah's custody log lands.
 */
const created: StaffUser[] = [];
const overrides = new Map<string, Partial<StaffUser>>();

export function allStaff(): StaffUser[] {
  return [...demoStaff(), ...created].map((u) => ({ ...u, ...overrides.get(u.id) }));
}

export function findStaffByEmail(email: string): StaffUser | undefined {
  const needle = email.trim().toLowerCase();
  return allStaff().find((u) => u.email.toLowerCase() === needle);
}

export function findStaffById(id: string): StaffUser | undefined {
  return allStaff().find((u) => u.id === id);
}

export function createMockUser(input: CreateUserRequest): StaffUser {
  if (findStaffByEmail(input.email)) {
    throw conflict("A user with that email already exists");
  }
  const user: StaffUser = {
    id: randomUUID(),
    displayName: input.displayName,
    email: input.email,
    role: input.role,
    createdAt: new Date().toISOString(),
    disabledAt: null,
  };
  created.push(user);
  return user;
}

export function updateMockUser(id: string, input: UpdateUserRequest): StaffUser {
  const current = findStaffById(id);
  if (!current) throw notFound("User");

  const patch: Partial<StaffUser> = {};
  if (input.role !== undefined) patch.role = input.role;
  if (input.disabled !== undefined) {
    patch.disabledAt = input.disabled ? new Date().toISOString() : null;
  }
  overrides.set(id, { ...overrides.get(id), ...patch });
  return { ...current, ...patch };
}
