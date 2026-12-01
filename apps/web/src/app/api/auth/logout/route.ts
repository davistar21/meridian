import { LogoutResponse } from "@meridian/core";
import { logout } from "@/server/auth/service";
import { clearSessionCookie, devSessionCookie, readSessionToken } from "@/server/auth/session";
import { getDb } from "@/server/db/client";
import { route } from "@/server/http/route";

/** POST /api/auth/logout - deletes the session row and clears both cookies. */
export const POST = route(async ({ req }) => {
  await logout(getDb(), readSessionToken(req));
  const res = Response.json(LogoutResponse.parse({ ok: true }));
  res.headers.append("set-cookie", clearSessionCookie());
  res.headers.append("set-cookie", devSessionCookie(""));
  return res;
});
