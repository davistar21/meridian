import { Id } from "@meridian/core";
import { requireRole } from "@/server/auth/session";
import { getDb } from "@/server/db/client";
import { route } from "@/server/http/route";
import { deleteClaim } from "@/server/voter/service";

/** DELETE /api/voter/claims/:id - vetted analyst only: personal details or abuse. */
export const DELETE = route<{ id: string }>(async ({ req, params }) => {
  const db = getDb();
  await requireRole(req, db, ["vetted_analyst"]);
  await deleteClaim(db, Id.parse(params.id));
  return { ok: true };
});
