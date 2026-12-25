import { ListSafetyAlertsResponse, type Role, b64urlDecode, b64urlEncode } from "@meridian/core";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { safetyAlerts, users, wards } from "@/server/db/schema";
import { noParams, requestAs, testDb } from "../../../../test/helpers";
import { prepareReport, sendReport, twoPlaces } from "../../../../test/ingest";
import {
  electionDateCoveringNow,
  issueCredential,
  jsonRequest,
  uniqueElectionDate,
} from "../../../../test/trust";
import { POST as HANDLED } from "./[id]/handled/route";
import { GET, POST } from "./route";

type Credential = Awaited<ReturnType<typeof issueCredential>>;

const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
const raise = (credential: Credential, openedAt = ago(1)) =>
  POST(jsonRequest(null, "/api/safety-alerts", "POST", { credential, openedAt }), noParams);
const list = async (role: Role) =>
  ListSafetyAlertsResponse.parse(
    await (await GET(requestAs(role, "/api/safety-alerts"), noParams)).json(),
  ).items;
const handle = (role: Role | null, id: string) =>
  HANDLED(jsonRequest(role, `/api/safety-alerts/${id}/handled`, "POST"), {
    params: Promise.resolve({ id }),
  });

async function freshCredential() {
  const [place] = await twoPlaces();
  return issueCredential(place.wardId, electionDateCoveringNow());
}

beforeEach(async () => {
  await testDb().delete(safetyAlerts);
});

describe("POST /api/safety-alerts", () => {
  it("shows the ward and time to the situation room, and keeps no code name", async () => {
    const credential = await freshCredential();
    const openedAt = ago(5);
    expect((await raise(credential, openedAt)).status).toBe(200);

    const [ward] = await testDb().select().from(wards).where(eq(wards.id, credential.wardId));
    const [alert, ...rest] = await list("volunteer");
    expect(rest).toHaveLength(0);
    expect(alert).toMatchObject({ wardName: ward!.name, openedAt });

    const stored = JSON.stringify(await testDb().select().from(safetyAlerts));
    expect(stored).not.toContain(credential.pseudonym);
    expect(stored).not.toContain(credential.signature);
  });

  it("works on any day, because danger doesn't keep to election hours", async () => {
    const [place] = await twoPlaces();
    const res = await raise(await issueCredential(place.wardId, uniqueElectionDate()));
    expect(res.status).toBe(200);
    expect(await list("admin")).toHaveLength(1);
  });

  it("refuses a forged code name", async () => {
    const credential = await freshCredential();
    const sig = b64urlDecode(credential.signature);
    sig[9] = (sig[9] ?? 0) ^ 1;
    const res = await raise({ ...credential, signature: b64urlEncode(sig) });
    expect(res.status).toBe(422);
    expect(await list("admin")).toHaveLength(0);
  });

  it("never dates an alert in the future, whatever the phone's clock says", async () => {
    await raise(await freshCredential(), ago(-600));
    const [alert] = await list("admin");
    expect(Date.parse(alert!.openedAt)).toBeLessThanOrEqual(Date.now() + 1_000);
  });

  it("keeps one alert per code name; only a newer PIN entry reopens a handled one", async () => {
    const credential = await freshCredential();
    const first = ago(10);
    await raise(credential, first);
    await raise(credential, first);
    const [alert, ...rest] = await list("admin");
    expect(rest).toHaveLength(0);

    expect((await handle("admin", alert!.id)).status).toBe(200);
    await raise(credential, first); // a late copy of the same alert
    expect(await list("admin")).toHaveLength(0);

    await raise(credential, ago(2));
    expect(await list("admin")).toHaveLength(1);
  });
});

describe("GET /api/safety-alerts", () => {
  it("names the last reported place only for vetted analysts", async () => {
    const { body, credential } = await prepareReport();
    const [place] = await twoPlaces();
    expect((await sendReport(body)).json.status).toBe("verified");
    await raise(credential);

    expect((await list("vetted_analyst"))[0]?.lastPlaceName).toBe(place.name);
    expect((await list("volunteer"))[0]).not.toHaveProperty("lastPlaceName");
    expect((await list("admin"))[0]).not.toHaveProperty("lastPlaceName");
  });

  it.each(["legal", "accreditation_officer"] as const)("is closed to %s", async (role) => {
    expect((await GET(requestAs(role, "/api/safety-alerts"), noParams)).status).toBe(403);
  });

  it("is closed to signed-out visitors", async () => {
    expect((await GET(requestAs(null, "/api/safety-alerts"), noParams)).status).toBe(401);
  });
});

describe("POST /api/safety-alerts/:id/handled", () => {
  it("records who handled it, and keeps the first person's name", async () => {
    await raise(await freshCredential());
    const [alert] = await list("vetted_analyst");
    await handle("vetted_analyst", alert!.id);
    await handle("admin", alert!.id);
    const [row] = await testDb()
      .select({ role: users.role, handledAt: safetyAlerts.handledAt })
      .from(safetyAlerts)
      .innerJoin(users, eq(users.id, safetyAlerts.handledBy))
      .where(eq(safetyAlerts.id, alert!.id));
    expect(row).toMatchObject({ role: "vetted_analyst", handledAt: expect.any(Date) });
  });

  it("is refused to volunteers and visitors, and 404 for an unknown alert", async () => {
    await raise(await freshCredential());
    const [alert] = await list("volunteer");
    expect((await handle("volunteer", alert!.id)).status).toBe(403);
    expect((await handle(null, alert!.id)).status).toBe(401);
    expect((await handle("admin", crypto.randomUUID())).status).toBe(404);
    expect(await list("volunteer")).toHaveLength(1);
  });
});
