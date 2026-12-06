/**
 * Cookies that may carry a staff session: the real one, the dev-login one
 * (development only) and the mock marker (mock runs only). The proxy uses
 * this for a cheap first check; requireStaff() does the real check.
 * Kept free of imports so the proxy bundle stays small.
 */
export const SESSION_COOKIE_NAMES = [
  "meridian_session",
  "meridian_dev_user",
  "meridian_mock_session",
] as const;

export function hasSessionCookie(has: (name: string) => boolean): boolean {
  return SESSION_COOKIE_NAMES.some(has);
}
