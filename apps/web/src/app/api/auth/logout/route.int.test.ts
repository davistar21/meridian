import { LogoutResponse } from "@meridian/core";
import { describe, expect, it } from "vitest";
import { requestAs } from "../../../../../test/helpers";
import { POST } from "./route";

describe("POST /api/auth/logout", () => {
  it("clears the session cookie", async () => {
    const res = await POST(requestAs("admin", "/api/auth/logout", { method: "POST" }), {
      params: Promise.resolve({}),
    });
    expect(res.status).toBe(200);
    expect(res.headers.get("x-meridian-mock")).toBe("1");
    expect(LogoutResponse.parse(await res.json()).ok).toBe(true);
    const cookie = res.headers.get("set-cookie") ?? "";
    expect(cookie).toContain("meridian_dev_user=");
    expect(cookie).toContain("Max-Age=0");
  });
});
