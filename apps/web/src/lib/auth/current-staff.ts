import type { StaffUser } from "@meridian/core";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { isMocked } from "@/lib/api/mode";
import { MOCK_SESSION_COOKIE, mockStaffFor } from "@/lib/api/mocks/auth";

/**
 * The signed-in staff member for a server component, or null. Validates the
 * session against the database the same way GET /api/auth/me does, so a page
 * guard can't be fooled by a cookie that merely exists.
 * Server components only: it reads the database directly.
 */
export async function getCurrentStaff(): Promise<StaffUser | null> {
  if (isMocked("auth.me")) {
    return mockStaffFor((await cookies()).get(MOCK_SESSION_COOKIE)?.value);
  }

  const cookie = (await headers()).get("cookie");
  if (!cookie) return null;

  // Loaded lazily so mock-only runs never need DATABASE_URL.
  const [{ getDb }, { getSession }, { staffById }] = await Promise.all([
    import("@/server/db/client"),
    import("@/server/auth/session"),
    import("@/server/auth/service"),
  ]);
  const db = getDb();
  // getSession reads only the cookie header; the URL is never used.
  const session = await getSession(new Request("http://localhost/", { headers: { cookie } }), db);
  if (!session) return null;
  const user = await staffById(db, session.userId);
  return user && !user.disabledAt ? user : null;
}

/**
 * For every situation-room page, not only the layout: layouts don't re-render
 * on client-side navigation, so a layout-only check can go stale.
 */
export async function requireStaff(): Promise<StaffUser> {
  const user = await getCurrentStaff();
  if (!user) redirect("/sign-in");
  return user;
}
