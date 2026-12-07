import { IssuerKeyResponse } from "@meridian/core";
import { beforeAll, describe, expect, it } from "vitest";
import { getOrCreateIssuerKey } from "@/server/trust/service";
import { testDb } from "../../../../../test/helpers";
import { jsonRequest, seededWardIds, uniqueElectionDate } from "../../../../../test/trust";
import { GET } from "./route";

const get = (id: string) =>
  GET(jsonRequest(null, `/api/issuer-keys/${id}`, "GET"), { params: Promise.resolve({ id }) });

let wardId: string;
beforeAll(async () => {
  [wardId] = await seededWardIds();
});

describe("GET /api/issuer-keys/:id", () => {
  it("returns the public half to anyone, and nothing private", async () => {
    const electionDate = uniqueElectionDate();
    const key = await getOrCreateIssuerKey(testDb(), wardId, electionDate);
    const res = await get(key.id);
    expect(res.status).toBe(200);
    const body = (await res.json()) as Record<string, unknown>;
    expect(IssuerKeyResponse.parse(body)).toEqual({
      issuerKeyId: key.id,
      wardId,
      electionDate,
      publicKeySpki: key.publicKeySpki,
    });
    expect(Object.keys(body).sort()).toEqual([
      "electionDate",
      "issuerKeyId",
      "publicKeySpki",
      "wardId",
    ]);
  });

  it("404s for an unknown key", async () => {
    expect((await get("ik_does-not-exist")).status).toBe(404);
  });
});
