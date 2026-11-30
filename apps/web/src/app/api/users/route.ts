import { CreateUserRequest, CreateUserResponse, ListUsersResponse } from "@meridian/core";
import { requireRole } from "@/server/auth/session";
import { getDb } from "@/server/db/client";
import { parseBody, route } from "@/server/http/route";
import { mockJson } from "@/server/mocks/response";
import { allStaff, createMockUser } from "@/server/mocks/users";

/** GET /api/users - admin only. Fixture users until the admin endpoints are real. */
export const GET = route(async ({ req }) => {
  const db = getDb();
  await requireRole(req, db, ["admin"]);
  return mockJson(ListUsersResponse.parse({ items: allStaff() }));
});

/** POST /api/users - admin only. In-memory until the users table and custody log land. */
export const POST = route(async ({ req }) => {
  const db = getDb();
  await requireRole(req, db, ["admin"]);
  const input = await parseBody(req, CreateUserRequest);
  return mockJson(CreateUserResponse.parse({ user: createMockUser(input) }), { status: 201 });
});
