import { z } from "zod";
import { StaffUser } from "./users";

/**
 * Staff sign-in contracts. Passwords are argon2id; a six-digit TOTP is
 * required once the account has a secret enrolled. Sessions are opaque
 * cookies backed by the sessions table (12h absolute / 1h idle).
 */
export const LoginRequest = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email()),
  password: z.string().min(8).max(200),
  /** Six-digit TOTP. Required once the account has a TOTP secret enrolled. */
  totp: z
    .string()
    .regex(/^\d{6}$/)
    .optional(),
});
export type LoginRequest = z.infer<typeof LoginRequest>;

export const LoginResponse = z.object({ user: StaffUser });
export type LoginResponse = z.infer<typeof LoginResponse>;

export const LogoutResponse = z.object({ ok: z.literal(true) });
export type LogoutResponse = z.infer<typeof LogoutResponse>;

/** GET /api/auth/me */
export const MeResponse = z.object({ user: StaffUser });
export type MeResponse = z.infer<typeof MeResponse>;
