import { z } from "zod";
import { Role } from "../enums";
import { Id, IsoDateTime } from "../primitives";

/**
 * CSO staff only. Observers are never users: they exist only as pseudonyms.
 * Email is the staff sign-in identifier and is stored lowercase.
 */
export const StaffUser = z.object({
  id: Id,
  displayName: z.string().min(1),
  email: z.email(),
  role: Role,
  createdAt: IsoDateTime,
  disabledAt: IsoDateTime.nullable(),
});
export type StaffUser = z.infer<typeof StaffUser>;

/** GET /api/users   (admin only) */
export const ListUsersResponse = z.object({ items: z.array(StaffUser) });
export type ListUsersResponse = z.infer<typeof ListUsersResponse>;

/** POST /api/users   (admin only) */
export const CreateUserRequest = z.object({
  displayName: z.string().trim().min(1).max(120),
  email: z.string().trim().toLowerCase().pipe(z.email()),
  role: Role,
});
export type CreateUserRequest = z.infer<typeof CreateUserRequest>;

/**
 * One-time credentials returned when an admin creates an account. The
 * password and TOTP secret are never retrievable again: the admin hands them
 * to the staff member out of band, and the response must not be stored.
 */
export const StaffCredentials = z.object({
  password: z.string().min(8),
  totpSecret: z.string().min(16),
  otpauthUrl: z.string().startsWith("otpauth://totp/"),
});
export type StaffCredentials = z.infer<typeof StaffCredentials>;

export const CreateUserResponse = z.object({
  user: StaffUser,
  credentials: StaffCredentials,
});
export type CreateUserResponse = z.infer<typeof CreateUserResponse>;

/** PATCH /api/users/:id   (admin only; role change or disable) */
export const UpdateUserRequest = z
  .object({
    role: Role.optional(),
    disabled: z.boolean().optional(),
  })
  .refine((u) => u.role !== undefined || u.disabled !== undefined, {
    message: "provide role or disabled",
  });
export type UpdateUserRequest = z.infer<typeof UpdateUserRequest>;

export const UpdateUserResponse = z.object({ user: StaffUser });
export type UpdateUserResponse = z.infer<typeof UpdateUserResponse>;
