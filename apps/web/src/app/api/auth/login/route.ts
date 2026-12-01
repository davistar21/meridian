import { LoginRequest, LoginResponse } from "@meridian/core";
import { login } from "@/server/auth/service";
import { getDb } from "@/server/db/client";
import { parseBody, route } from "@/server/http/route";

/**
 * POST /api/auth/login - email + password + TOTP.
 * On success the response sets an opaque, HttpOnly session cookie.
 */
export const POST = route(async ({ req }) => {
  const db = getDb();
  const input = await parseBody(req, LoginRequest);
  const { user, cookie } = await login(db, input);
  return Response.json(LoginResponse.parse({ user }), {
    status: 200,
    headers: { "set-cookie": cookie },
  });
});
