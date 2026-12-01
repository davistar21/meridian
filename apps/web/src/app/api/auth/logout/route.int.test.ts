import { LogoutResponse } from "@meridian/core";
import { describe, expect, it } from "vitest";
import { noParams, requestAs } from "../../../../../test/helpers";
import { POST } from "./route";

describe("POST /api/auth/logout", () => {
  it("clears both session cookies", async () => {
    const res = await POST(requestAs("admin", "/api/auth/logout", { method: "POST" }), noParams);
    expect(res.status).toBe(200);
    expect(LogoutResponse.parse(await res.json()).ok).toBe(true);

    const cookies = res.headers.getSetCookie();
    expect(cookies.some((c) => c.startsWith("meridian_session=") && c.includes("Max-Age=0"))).toBe(
      true,
    );
    expect(cookies.some((c) => c.startsWith("meridian_dev_user=") && c.includes("Max-Age=0"))).toBe(
      true,
    );
  });
});
