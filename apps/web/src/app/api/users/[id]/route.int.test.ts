import { UpdateUserResponse } from "@meridian/core";
import { describe, expect, it } from "vitest";
import { requestAs } from "../../../../../test/helpers";
import { PATCH } from "./route";

const params = (id: string) => ({ params: Promise.resolve({ id }) });
const ADMIN = "00000000-0000-4000-8000-000000000001";
const ANALYST = "00000000-0000-4000-8000-000000000003";

function patch(body: unknown, id = ADMIN, role: "admin" | "vetted_analyst" = "admin") {
  return requestAs(role, `/api/users/${id}`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("PATCH /api/users/:id", () => {
  it("changes a role", async () => {
    const res = await PATCH(patch({ role: "legal" }, ANALYST), params(ANALYST));
    expect(res.status).toBe(200);
    expect(res.headers.get("x-meridian-mock")).toBe("1");
    expect(UpdateUserResponse.parse(await res.json()).user.role).toBe("legal");
  });

  it("disables and re-enables a user", async () => {
    const disabled = await PATCH(patch({ disabled: true }, ADMIN), params(ADMIN));
    expect(UpdateUserResponse.parse(await disabled.json()).user.disabledAt).toBeTruthy();

    const enabled = await PATCH(patch({ disabled: false }, ADMIN), params(ADMIN));
    expect(UpdateUserResponse.parse(await enabled.json()).user.disabledAt).toBeNull();
  });

  it("returns 404 for an unknown user", async () => {
    const id = "11111111-1111-4111-8111-111111111111";
    const res = await PATCH(patch({ role: "legal" }, id), params(id));
    expect(res.status).toBe(404);
  });

  it("returns 400 when no change is supplied", async () => {
    const res = await PATCH(patch({}, ADMIN), params(ADMIN));
    expect(res.status).toBe(400);
  });

  it("forbids non-admins", async () => {
    const res = await PATCH(patch({ role: "admin" }, ADMIN, "vetted_analyst"), params(ADMIN));
    expect(res.status).toBe(403);
  });
});
