import { Id, UpdateUserRequest, UpdateUserResponse } from "@meridian/core";
import { requireRole } from "@/server/auth/session";
import { getDb } from "@/server/db/client";
import { parseBody, route } from "@/server/http/route";
import { mockJson } from "@/server/mocks/response";
import { updateMockUser } from "@/server/mocks/users";

/** PATCH /api/users/:id - admin only: role change or disable. */
export const PATCH = route<{ id: string }>(async ({ req, params }) => {
  const db = getDb();
  await requireRole(req, db, ["admin"]);
  const id = Id.parse(params.id);
  const input = await parseBody(req, UpdateUserRequest);
  return mockJson(UpdateUserResponse.parse({ user: updateMockUser(id, input) }));
});
