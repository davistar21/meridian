import { describe, expect, it } from "vitest";
import { noParams, requestAs } from "../../../../test/helpers";
import { GET } from "./route";

describe("GET /api/access-log", () => {
  it("is for admins only", async () => {
    expect((await GET(requestAs("admin", "/api/access-log"), noParams)).status).toBe(200);
    for (const role of ["legal", "vetted_analyst", "volunteer", "accreditation_officer"] as const) {
      expect((await GET(requestAs(role, "/api/access-log"), noParams)).status).toBe(403);
    }
  });
});
