import { LogoutResponse } from "@meridian/core";
import { route } from "@/server/http/route";
import { logoutMock } from "@/server/mocks/auth";
import { mockJson } from "@/server/mocks/response";

/** POST /api/auth/logout - clears the dev session cookie. */
export const POST = route(async () => {
  return mockJson(LogoutResponse.parse({ ok: true }), {
    headers: { "set-cookie": logoutMock() },
  });
});
