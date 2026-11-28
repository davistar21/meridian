import { DEV_SESSION_COOKIE } from "@/server/auth/session";
import { env } from "@/server/env";
import { ApiError } from "@/server/http/errors";
import { route } from "@/server/http/route";

/**
 * GET /api/dev/login?userId=<seeded user id>   (development only)
 * Sets the dev session cookie so the frontend can act as any seeded role.
 * See DEMO_USERS in src/server/db/seed/synthetic.ts. Use ?userId= with no value to sign out.
 */
export const GET = route(async ({ req }) => {
  if (!env().AUTH_DEV_LOGIN) throw new ApiError("not_found", "Not found");
  const userId = new URL(req.url).searchParams.get("userId") ?? "";
  const res = Response.json({ ok: true, userId: userId || null });
  const maxAge = userId ? 60 * 60 * 12 : 0;
  res.headers.append(
    "set-cookie",
    `${DEV_SESSION_COOKIE}=${encodeURIComponent(userId)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}`,
  );
  return res;
});
