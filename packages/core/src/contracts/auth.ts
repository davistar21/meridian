import { z } from "zod";
import { StaffUser } from "./users";

/**
 * Staff sign-in contracts. The real implementation (password + TOTP or
 * passkeys) lands by 3 Dec behind the same getSession()/requireRole() seam;
 * until then these endpoints return fixture users marked x-meridian-mock.
 */
export const LoginRequest = z.object({
  email: z.email(),
  password: z.string().min(8).max(200),
});
export type LoginRequest = z.infer<typeof LoginRequest>;

export const LoginResponse = z.object({ user: StaffUser });
export type LoginResponse = z.infer<typeof LoginResponse>;

export const LogoutResponse = z.object({ ok: z.literal(true) });
export type LogoutResponse = z.infer<typeof LogoutResponse>;

/** GET /api/auth/me */
export const MeResponse = z.object({ user: StaffUser });
export type MeResponse = z.infer<typeof MeResponse>;
