import {
  AskResponse,
  CheckClaimResponse,
  ListVoterClaimsResponse,
  type Role,
} from "@meridian/core";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { noParams, requestAs, testDb } from "../../../../test/helpers";
import { voterClaims } from "@/server/db/schema";
import { POST as ASK } from "./ask/route";
import { POST as CHECK } from "./check/route";
import { DELETE } from "./claims/[id]/route";
import { POST as REVIEW } from "./claims/[id]/review/route";
import { GET as LIST } from "./claims/route";

const post = (role: Role | null, path: string, body: unknown) =>
  requestAs(role, path, { method: "POST", body: JSON.stringify(body) });
const params = (id: string) => ({ params: Promise.resolve({ id }) });

const check = async (text: string) =>
  CheckClaimResponse.parse(
    await (await CHECK(post(null, "/api/voter/check", { text }), noParams)).json(),
  );
const list = async () =>
  ListVoterClaimsResponse.parse(
    await (await LIST(requestAs("vetted_analyst", "/api/voter/claims"), noParams)).json(),
  ).items;
const review = (role: Role | null, id: string, body: unknown) =>
  REVIEW(post(role, `/api/voter/claims/${id}/review`, body), params(id));

const CLAIM = "You can vote at any polling unit";
const VERDICT = {
  verdict: "false",
  explanation: "You can only vote at the polling unit where you registered.",
  clauses: [16],
};

const clear = () => testDb().delete(voterClaims);
beforeEach(async () => void (await clear()));
afterAll(async () => void (await clear()));

describe("POST /api/voter/ask", () => {
  it("answers signed-out voters with the clause, and stores nothing", async () => {
    const res = await ASK(
      post(null, "/api/voter/ask", { text: "What time do polls close?" }),
      noParams,
    );
    const body = AskResponse.parse(await res.json());
    expect(body.outcome).toBe("answered");
    expect(body.sources[0]?.clause).toBe(21);
    expect(await list()).toEqual([]);
  });

  it("says it doesn't know, and rejects empty or huge text", async () => {
    const ask = (text: string) => ASK(post(null, "/api/voter/ask", { text }), noParams);
    expect(AskResponse.parse(await (await ask("How do I collect my PVC?")).json()).outcome).toBe(
      "not_covered",
    );
    expect((await ask(" ")).status).toBe(400);
    expect((await ask("a".repeat(501))).status).toBe(400);
  });
});

describe("checking and reviewing claims", () => {
  it("goes from unverified to a person's verdict, for that exact claim only", async () => {
    expect(await check(CLAIM)).toMatchObject({ verdict: "unverified", decidedBy: "nobody" });
    await check(`${CLAIM.toUpperCase()}!!`);
    const [queued] = await list();
    expect(queued).toMatchObject({ text: CLAIM, timesSeen: 2, review: null });
    expect(queued?.related.map((s) => s.clause)).toContain(16);

    expect((await review("vetted_analyst", queued!.id, VERDICT)).status).toBe(200);
    expect(await check(CLAIM)).toMatchObject({
      verdict: "false",
      decidedBy: "reviewer",
      explanation: VERDICT.explanation,
    });
    // The opposite claim must not inherit the verdict; it only points at the similar one.
    expect(await check("You can't vote at any polling unit")).toMatchObject({
      verdict: "unverified",
      decidedBy: "nobody",
      similar: { text: CLAIM, verdict: "false" },
    });
  });

  it("refuses new claims past the site-wide limit but still answers known ones", async () => {
    await check(CLAIM);
    await testDb()
      .insert(voterClaims)
      .values(Array.from({ length: 60 }, (_, i) => ({ text: `claim ${i}`, key: `claim ${i}` })));
    const send = (text: string) => CHECK(post(null, "/api/voter/check", { text }), noParams);
    expect((await send("Something nobody has sent before")).status).toBe(429);
    expect((await send(CLAIM)).status).toBe(200);
  });

  it("points at the rule that may settle a claim without judging it", async () => {
    const r = await check("They said voting now closes at 4pm");
    expect(r).toMatchObject({ verdict: "unverified", decidedBy: "nobody" });
    expect(r.sources.map((s) => s.clause)).toContain(21);
  });

  it("stores no phone numbers", async () => {
    await check("Text your PVC number to 0803 123 4567 to vote");
    expect((await list())[0]?.text).toBe("Text your PVC number to [number removed] to vote");
  });

  it("lets only vetted analysts review or remove, and only with a clause we hold", async () => {
    await check(CLAIM);
    const id = (await list())[0]!.id;
    expect((await review(null, id, VERDICT)).status).toBe(401);
    expect((await review("admin", id, VERDICT)).status).toBe(403);
    expect((await review("vetted_analyst", id, { ...VERDICT, clauses: [] })).status).toBe(400);
    expect((await review("vetted_analyst", id, { ...VERDICT, clauses: [99] })).status).toBe(400);
    expect((await LIST(requestAs(null, "/api/voter/claims"), noParams)).status).toBe(401);
    expect((await LIST(requestAs("volunteer", "/api/voter/claims"), noParams)).status).toBe(403);

    const remove = (role: Role) =>
      DELETE(requestAs(role, `/api/voter/claims/${id}`, { method: "DELETE" }), params(id));
    expect((await remove("admin")).status).toBe(403);
    expect((await remove("vetted_analyst")).status).toBe(200);
    expect(await list()).toEqual([]);
  });
});
