import { MeResponse } from "@meridian/core";
import { describe, expect, it } from "vitest";
import { noParams, requestAs } from "../../../../../test/helpers";
import { GET } from "./route";

describe("GET /api/auth/me", () => {
  it("returns the signed-in staff member from the dev seam", async () => {
    const res = await GET(requestAs("volunteer", "/api/auth/me"), noParams);
    expect(res.status).toBe(200);
    expect(res.headers.get("x-meridian-mock")).toBeNull();
    const body = MeResponse.parse(await res.json());
    expect(body.user.role).toBe("volunteer");
    expect(body.user.displayName).toBe("Ifeoma Nwosu");
    expect(body.user.email).toBe("ifeoma.nwosu@meridian.test");
  });

  it("rejects signed-out requests", async () => {
    const res = await GET(requestAs(null, "/api/auth/me"), noParams);
    expect(res.status).toBe(401);
  });
});
