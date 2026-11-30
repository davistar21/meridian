import { LoginRequest, LoginResponse } from "@meridian/core";
import { env } from "@/server/env";
import { forbidden } from "@/server/http/errors";
import { parseBody, route } from "@/server/http/route";
import { loginMock } from "@/server/mocks/auth";
import { mockJson } from "@/server/mocks/response";

/**
 * POST /api/auth/login - mock staff sign-in (any 8+ character password).
 * Replaced by password + TOTP or passkeys behind the same contract.
 */
export const POST = route(async ({ req }) => {
  if (!env().AUTH_DEV_LOGIN) throw forbidden();
  const input = await parseBody(req, LoginRequest);
  const { user, setCookie } = loginMock(input);
  return mockJson(LoginResponse.parse({ user }), { headers: { "set-cookie": setCookie } });
});
