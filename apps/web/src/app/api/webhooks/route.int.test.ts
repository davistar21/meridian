import {
  CreateWebhookResponse,
  IncidentReviewedPayload,
  ListWebhookDeliveriesResponse,
  ListWebhooksResponse,
  Webhook,
  WebhookEnvelope,
} from "@meridian/core";
import { and, eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { noParams, requestAs, resetIncidents, testDb } from "../../../../test/helpers";
import { POST as review } from "../incidents/[id]/reviews/route";
import { GET as deliveries } from "./[id]/deliveries/route";
import { DELETE, PATCH } from "./[id]/route";
import { POST as test } from "./[id]/test/route";
import { GET, POST } from "./route";
import { jobs, webhookDeliveries, webhooks } from "@/server/db/schema";

const params = (id: string) => ({ params: Promise.resolve({ id }) });
const json = (body: unknown, method = "POST") => ({
  method,
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
});

async function create(events = ["incident.reviewed"]) {
  const res = await POST(
    requestAs(
      "admin",
      "/api/webhooks",
      json({ name: "Partner situation room", url: "https://partner.example/hook", events }),
    ),
    noParams,
  );
  expect(res.status).toBe(201);
  return CreateWebhookResponse.parse(await res.json());
}

async function clear() {
  await testDb().delete(webhooks);
  await testDb().delete(jobs).where(eq(jobs.type, "deliver_webhook"));
}

describe("/api/webhooks", () => {
  beforeEach(async () => {
    await clear();
    await resetIncidents();
  });
  afterEach(clear);

  it("is for admins only", async () => {
    const res = await GET(requestAs("vetted_analyst", "/api/webhooks"), noParams);
    expect(res.status).toBe(403);
  });

  it("returns the secret once and never lists it", async () => {
    const { webhook, secret } = await create();
    expect(secret).toMatch(/^whsec_[\w-]{43}$/);
    expect(webhook.active).toBe(true);

    const list = await GET(requestAs("admin", "/api/webhooks"), noParams);
    const text = await list.text();
    expect(text).not.toContain(secret);
    expect(ListWebhooksResponse.parse(JSON.parse(text)).items).toHaveLength(1);
  });

  it("refuses an address that isn't http", async () => {
    const res = await POST(
      requestAs(
        "admin",
        "/api/webhooks",
        json({ name: "x", url: "ftp://example.org", events: ["incident.reviewed"] }),
      ),
      noParams,
    );
    expect(res.status).toBe(400);
  });

  it("queues a ward-level delivery when an analyst reviews an incident", async () => {
    const { webhook } = await create();
    const id = "00000000-0000-4000-8000-000000000004";
    const res = await review(
      requestAs(
        "vetted_analyst",
        `/api/incidents/${id}/reviews`,
        json({ credible: true, outcome: "escalate", escalatedTo: "INEC Lagos REC desk" }),
      ),
      params(id),
    );
    expect(res.status).toBe(201);

    const [row] = await testDb()
      .select()
      .from(webhookDeliveries)
      .where(eq(webhookDeliveries.webhookId, webhook.id));
    expect(row?.status).toBe("pending");
    const envelope = WebhookEnvelope.parse(JSON.parse(row!.body));
    expect(envelope.event).toBe("incident.reviewed");
    expect(envelope.id).toBe(row!.id);
    const data = IncidentReviewedPayload.parse(envelope.data);
    expect(data).toMatchObject({ id, outcome: "escalate", escalatedTo: "INEC Lagos REC desk" });
    expect(data.ward.name).not.toBe("");
    // No location, media or code name can leave in a webhook.
    expect(row!.body).not.toMatch(/"(lat|lng|point|mediaUrl|pseudonym\w*)"/);

    const queued = await testDb()
      .select()
      .from(jobs)
      .where(and(eq(jobs.type, "deliver_webhook"), eq(jobs.status, "queued")));
    expect(queued.map((j) => j.payload)).toEqual([{ deliveryId: row!.id }]);
    expect(queued[0]?.maxAttempts).toBe(6);
  });

  it("sends nothing to a webhook that is turned off", async () => {
    const { webhook } = await create();
    const off = await PATCH(
      requestAs("admin", `/api/webhooks/${webhook.id}`, json({ active: false }, "PATCH")),
      params(webhook.id),
    );
    expect(Webhook.parse(await off.json()).active).toBe(false);

    const id = "00000000-0000-4000-8000-000000000004";
    await review(
      requestAs(
        "vetted_analyst",
        `/api/incidents/${id}/reviews`,
        json({ credible: true, outcome: "record" }),
      ),
      params(id),
    );
    expect(await testDb().select().from(webhookDeliveries)).toHaveLength(0);

    const ping = await test(
      requestAs("admin", `/api/webhooks/${webhook.id}/test`, { method: "POST" }),
      params(webhook.id),
    );
    expect(ping.status).toBe(409);
  });

  it("queues a test ping and lists it as a delivery", async () => {
    const { webhook } = await create();
    const ping = await test(
      requestAs("admin", `/api/webhooks/${webhook.id}/test`, { method: "POST" }),
      params(webhook.id),
    );
    expect(ping.status).toBe(202);
    const list = await deliveries(
      requestAs("admin", `/api/webhooks/${webhook.id}/deliveries`),
      params(webhook.id),
    );
    const body = ListWebhookDeliveriesResponse.parse(await list.json());
    expect(body.items.map((d) => [d.event, d.status])).toEqual([["ping", "pending"]]);
  });

  it("deletes a webhook with its history", async () => {
    const { webhook } = await create();
    await test(
      requestAs("admin", `/api/webhooks/${webhook.id}/test`, { method: "POST" }),
      params(webhook.id),
    );
    const res = await DELETE(
      requestAs("admin", `/api/webhooks/${webhook.id}`, { method: "DELETE" }),
      params(webhook.id),
    );
    expect(res.status).toBe(200);
    expect(await testDb().select().from(webhookDeliveries)).toHaveLength(0);
  });
});
