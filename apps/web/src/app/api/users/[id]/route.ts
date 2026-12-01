import { Id, UpdateUserRequest, UpdateUserResponse } from "@meridian/core";
import { requireRole } from "@/server/auth/session";
import { getDb } from "@/server/db/client";
import { parseBody, route } from "@/server/http/route";
import { updateStaff } from "@/server/users/service";

/** PATCH /api/users/:id - admin only: role change, disable or re-enable. */
export const PATCH = route<{ id: string }>(async ({ req, params }) => {
  const db = getDb();
  const session = await requireRole(req, db, ["admin"]);
  const id = Id.parse(params.id);
  const input = await parseBody(req, UpdateUserRequest);
  return UpdateUserResponse.parse({
    user: await updateStaff(db, session.userId, id, input),
  });
});
