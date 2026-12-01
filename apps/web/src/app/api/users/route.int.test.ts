import { CreateUserResponse, ListUsersResponse } from "@meridian/core";
import { describe, expect, it } from "vitest";
import { noParams, requestAs } from "../../../../test/helpers";
import { GET, POST } from "./route";

function create(body: unknown) {
  return requestAs("admin", "/api/users", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("GET /api/users", () => {
  it("lists the five demo roles for an admin, marked as mock", async () => {
    const res = await GET(requestAs("admin", "/api/users"), noParams);
    expect(res.status).toBe(200);
    expect(res.headers.get("x-meridian-mock")).toBe("1");
    const body = ListUsersResponse.parse(await res.json());
    expect(body.items).toHaveLength(5);
    expect(new Set(body.items.map((u) => u.role)).size).toBe(5);
  });

  it("forbids non-admins", async () => {
    const res = await GET(requestAs("vetted_analyst", "/api/users"), noParams);
    expect(res.status).toBe(403);
  });

  it("rejects signed-out requests", async () => {
    const res = await GET(requestAs(null, "/api/users"), noParams);
    expect(res.status).toBe(401);
  });
});

describe("POST /api/users", () => {
  it("creates a user for an admin and lists it afterwards", async () => {
    const created = await POST(
      create({
        displayName: "Demo New Analyst",
        email: "new.analyst@demo.meridian",
        role: "volunteer",
      }),
      noParams,
    );
    expect(created.status).toBe(201);
    const body = CreateUserResponse.parse(await created.json());
    expect(body.user.displayName).toBe("Demo New Analyst");

    const listed = await GET(requestAs("admin", "/api/users"), noParams);
    const users = ListUsersResponse.parse(await listed.json()).items;
    expect(users.some((u) => u.id === body.user.id)).toBe(true);
  });

  it("returns 409 for a duplicate email", async () => {
    const res = await POST(
      create({ displayName: "Copy", email: "analyst@demo.meridian", role: "volunteer" }),
      noParams,
    );
    expect(res.status).toBe(409);
  });

  it("returns 400 for an invalid role", async () => {
    const res = await POST(
      create({ displayName: "Bad Role", email: "bad@demo.meridian", role: "observer" }),
      noParams,
    );
    expect(res.status).toBe(400);
  });

  it("forbids non-admins", async () => {
    const res = await POST(
      requestAs("vetted_analyst", "/api/users", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          displayName: "Nope",
          email: "nope@demo.meridian",
          role: "volunteer",
        }),
      }),
      noParams,
    );
    expect(res.status).toBe(403);
  });
});
