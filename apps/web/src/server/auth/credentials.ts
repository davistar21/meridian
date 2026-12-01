import { randomBytes } from "node:crypto";
import type { StaffCredentials } from "@meridian/core";
import { base32Encode } from "./totp";

const TOTP_BYTES = 20;
const PASSWORD_BYTES = 18;
const ISSUER = "Meridian";

/**
 * Generate the one-time credentials for a new staff account. The caller must
 * return these to the admin exactly once and must never log or persist the
 * plaintext password; only its argon2id hash is stored.
 */
export function generateStaffCredentials(email: string): StaffCredentials {
  const password = randomBytes(PASSWORD_BYTES).toString("base64url");
  const totpSecret = base32Encode(randomBytes(TOTP_BYTES));
  const label = `${encodeURIComponent(ISSUER)}:${encodeURIComponent(email)}`;
  const otpauthUrl = [
    `otpauth://totp/${label}`,
    `?secret=${totpSecret}`,
    `&issuer=${encodeURIComponent(ISSUER)}`,
    "&algorithm=SHA1",
    "&digits=6",
    "&period=30",
  ].join("");
  return { password, totpSecret, otpauthUrl };
}
