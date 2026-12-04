import { IssuerKeyResponse } from "@meridian/core";
import { getDb } from "@/server/db/client";
import { route } from "@/server/http/route";
import { getIssuerKey } from "@/server/trust/service";

/** GET /api/issuer-keys/:id - public: the key that verifies a ward's pseudonyms. */
export const GET = route<{ id: string }>(async ({ params }) => {
  return IssuerKeyResponse.parse(await getIssuerKey(getDb(), params.id));
});
