import {
  ListCustodianKeysResponse,
  RegisterCustodianKeyRequest,
  RegisterCustodianKeyResponse,
} from "@meridian/core";
import { requireRole } from "@/server/auth/session";
import { getDb } from "@/server/db/client";
import { parseBody, route } from "@/server/http/route";
import { listCustodianKeys, registerCustodianKey } from "@/server/trust/service";

/** GET /api/custodian-keys - the current A/B/C public keys the officer's browser seals to. */
export const GET = route(async ({ req }) => {
  const db = getDb();
  await requireRole(req, db, ["accreditation_officer", "admin"]);
  return ListCustodianKeysResponse.parse({ items: await listCustodianKeys(db) });
});

/** POST /api/custodian-keys - admin registers a custodian's public key, retiring the old one. */
export const POST = route(async ({ req }) => {
  const db = getDb();
  await requireRole(req, db, ["admin"]);
  const input = await parseBody(req, RegisterCustodianKeyRequest);
  const key = await registerCustodianKey(db, input);
  return Response.json(RegisterCustodianKeyResponse.parse(key), { status: 201 });
});
