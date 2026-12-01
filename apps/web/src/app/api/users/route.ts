import { CreateUserRequest, CreateUserResponse, ListUsersResponse } from "@meridian/core";
import { requireRole } from "@/server/auth/session";
import { getDb } from "@/server/db/client";
import { parseBody, route } from "@/server/http/route";
import { createStaff, listStaff } from "@/server/users/service";

/** GET /api/users - admin only: every staff account, including disabled ones. */
export const GET = route(async ({ req }) => {
  const db = getDb();
  await requireRole(req, db, ["admin"]);
  return ListUsersResponse.parse({ items: await listStaff(db) });
});

/**
 * POST /api/users - admin only. Creates a real account and returns its
 * password + TOTP secret exactly once so the admin can hand them over.
 */
export const POST = route(async ({ req }) => {
  const db = getDb();
  const session = await requireRole(req, db, ["admin"]);
  const input = await parseBody(req, CreateUserRequest);
  const { user, credentials } = await createStaff(db, session.userId, input);
  return Response.json(CreateUserResponse.parse({ user, credentials }), { status: 201 });
});
