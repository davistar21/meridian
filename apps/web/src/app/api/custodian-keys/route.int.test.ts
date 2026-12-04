import {
  ListCustodianKeysResponse,
  RegisterCustodianKeyResponse,
  b64urlEncode,
} from "@meridian/core";
import { beforeAll, describe, expect, it } from "vitest";
import { noParams } from "../../../../test/helpers";
import { type TestCustodian, jsonRequest, makeCustodians } from "../../../../test/trust";
import { GET, POST } from "./route";

let custodians: TestCustodian[];
beforeAll(async () => {
  custodians = await makeCustodians();
}, 120_000);

const register = (role: Parameters<typeof jsonRequest>[0], body: unknown) =>
  POST(jsonRequest(role, "/api/custodian-keys", "POST", body), noParams);

describe("/api/custodian-keys", () => {
  it("admin registers A, B and C; officers can list the current three", async () => {
    for (const c of custodians) {
      const res = await register("admin", {
        custodian: c.custodian,
        publicKeySpki: c.publicKeySpki,
      });
      expect(res.status).toBe(201);
      RegisterCustodianKeyResponse.parse(await res.json());
    }
    const res = await GET(
      jsonRequest("accreditation_officer", "/api/custodian-keys", "GET"),
      noParams,
    );
    expect(res.status).toBe(200);
    const { items } = ListCustodianKeysResponse.parse(await res.json());
    expect(items.map((k) => k.custodian)).toEqual(["A", "B", "C"]);
    expect(items.map((k) => k.publicKeySpki)).toEqual(custodians.map((c) => c.publicKeySpki));
  });

  it("a new key for a custodian retires the old one", async () => {
    const a = custodians[0]!;
    const first = RegisterCustodianKeyResponse.parse(
      await (await register("admin", { custodian: "A", publicKeySpki: a.publicKeySpki })).json(),
    );
    const second = RegisterCustodianKeyResponse.parse(
      await (await register("admin", { custodian: "A", publicKeySpki: a.publicKeySpki })).json(),
    );
    const { items } = ListCustodianKeysResponse.parse(
      await (await GET(jsonRequest("admin", "/api/custodian-keys", "GET"), noParams)).json(),
    );
    const current = items.filter((k) => k.custodian === "A");
    expect(current.map((k) => k.custodianKeyId)).toEqual([second.custodianKeyId]);
    expect(first.custodianKeyId).not.toBe(second.custodianKeyId);
  });

  it("rejects keys that aren't RSA or are too weak", async () => {
    const garbage = await register("admin", {
      custodian: "B",
      publicKeySpki: b64urlEncode(new Uint8Array(40)),
    });
    expect(garbage.status).toBe(400);

    const weak = await crypto.subtle.generateKey(
      {
        name: "RSA-OAEP",
        hash: "SHA-256",
        modulusLength: 1024,
        publicExponent: new Uint8Array([1, 0, 1]),
      },
      true,
      ["encrypt", "decrypt"],
    );
    const spki = b64urlEncode(
      new Uint8Array(await crypto.subtle.exportKey("spki", weak.publicKey)),
    );
    expect((await register("admin", { custodian: "B", publicKeySpki: spki })).status).toBe(400);
  });

  it("only admins register; only officers and admins list", async () => {
    const body = { custodian: "C", publicKeySpki: custodians[2]!.publicKeySpki };
    expect((await register(null, body)).status).toBe(401);
    expect((await register("accreditation_officer", body)).status).toBe(403);
    expect((await GET(jsonRequest(null, "/api/custodian-keys", "GET"), noParams)).status).toBe(401);
    expect(
      (await GET(jsonRequest("vetted_analyst", "/api/custodian-keys", "GET"), noParams)).status,
    ).toBe(403);
  });
});
