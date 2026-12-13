import { IncidentDetail, ReviewIncidentResponse } from "@meridian/core";
import { beforeEach, describe, expect, it } from "vitest";
import { requestAs, resetIncidents } from "../../../../../../test/helpers";
import { GET as getIncident } from "../route";
import { POST } from "./route";

const params = (id: string) => ({ params: Promise.resolve({ id }) });

function post(role: Parameters<typeof requestAs>[0], id: string, body: unknown) {
  return requestAs(role, `/api/incidents/${id}/reviews`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("POST /api/incidents/:id/reviews", () => {
  beforeEach(resetIncidents);

  it("lets a vetted analyst confirm an incident", async () => {
    const id = "00000000-0000-4000-8000-000000000004";
    const res = await POST(post("vetted_analyst", id, { action: "confirm" }), params(id));
    expect(res.status).toBe(201);
    expect(res.headers.get("x-meridian-mock")).toBeNull();
    const body = ReviewIncidentResponse.parse(await res.json());
    expect(body.review.action).toBe("confirm");
    expect(body.incident.status).toBe("confirmed");
  });

  it("lets legal escalate an incident sent to legal", async () => {
    const id = "00000000-0000-4000-8000-000000000001";
    const res = await POST(
      post("legal", id, { action: "escalate", comment: "Send to the state coordinator" }),
      params(id),
    );
    expect(res.status).toBe(201);
    const body = ReviewIncidentResponse.parse(await res.json());
    expect(body.incident.status).toBe("escalated");
    expect(body.review.comment).toBe("Send to the state coordinator");
  });

  it("gives legal a 404 for an incident not sent to legal", async () => {
    const id = "00000000-0000-4000-8000-000000000006";
    const res = await POST(post("legal", id, { action: "escalate" }), params(id));
    expect(res.status).toBe(404);
  });

  it("records a correction's type", async () => {
    const id = "00000000-0000-4000-8000-000000000002";
    const res = await POST(
      post("vetted_analyst", id, { action: "correct", type: "over_voting" }),
      params(id),
    );
    const body = ReviewIncidentResponse.parse(await res.json());
    expect(body.review.type).toBe("over_voting");
    expect(body.incident.type).toBe("over_voting");
    expect(body.incident.typeConfirmed).toBe(true);
  });

  it("persists the new status for later reads", async () => {
    const id = "00000000-0000-4000-8000-000000000003";
    await POST(post("vetted_analyst", id, { action: "dismiss" }), params(id));
    const res = await getIncident(requestAs("volunteer", `/api/incidents/${id}`), params(id));
    expect(IncidentDetail.parse(await res.json()).status).toBe("dismissed");
  });

  it("rejects a correction without a type", async () => {
    const id = "00000000-0000-4000-8000-000000000002";
    const res = await POST(post("vetted_analyst", id, { action: "correct" }), params(id));
    expect(res.status).toBe(400);
  });

  it("forbids a volunteer from reviewing", async () => {
    const id = "00000000-0000-4000-8000-000000000001";
    const res = await POST(post("volunteer", id, { action: "confirm" }), params(id));
    expect(res.status).toBe(403);
  });

  it("returns 404 for an unknown incident", async () => {
    const id = "11111111-1111-4111-8111-111111111111";
    const res = await POST(post("vetted_analyst", id, { action: "confirm" }), params(id));
    expect(res.status).toBe(404);
  });

  it("rejects signed-out requests", async () => {
    const id = "00000000-0000-4000-8000-000000000001";
    const res = await POST(post(null, id, { action: "confirm" }), params(id));
    expect(res.status).toBe(401);
  });
});
