import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Session } from "../auth/session";
import type { Db } from "../db/connect";

const INCIDENT = "00000000-0000-4000-8000-0000000c0001";
const calls: { name: string; args: Record<string, unknown> }[] = [];

vi.mock("../env", () => ({
  env: () => ({ GROQ_API_KEY: "test-key", BRIEF_MODEL: "test-model", BRIEF_PROVIDER: undefined }),
}));
vi.mock("./tools", () => ({
  toolSpecs: () => [
    { name: "get_incident", description: "", parameters: {} },
    { name: "place_history", description: "", parameters: {} },
  ],
  bindTools: () => ({
    load: async () => ({ id: INCIDENT }),
    call: async (name: string, args: Record<string, unknown>) => {
      calls.push({ name, args });
      return { data: { ok: true }, asked: `asked ${name}`, found: `found ${name}` };
    },
  }),
}));

const { draftBrief, briefProvider } = await import("./agent");

const brief = {
  summary: "Four observers said vote buying at one polling unit.",
  typeAssessment: {
    fitsType: true,
    suggestedType: null,
    why: "All four observers said vote buying.",
  },
  points: [{ text: "Four separate witnesses.", basis: "reports" }],
  openQuestions: ["Is the GPS flag on report 3 explained?"],
};

/** A model turn: tool calls, a text draft, JSON output, or an HTTP error. */
type Turn =
  | { tools: { name: string; args: unknown }[] }
  | { text: string }
  | { json: unknown }
  | { status: number; code?: string }
  | { network: true };

interface SentBody {
  tools?: { function: { name: string } }[];
  tool_choice?: unknown;
  response_format?: unknown;
  messages: { role: string; content: string | null }[];
}

function scriptModel(turns: Turn[]) {
  const bodies: SentBody[] = [];
  const fetchMock = vi.fn(async (_url: string, init: RequestInit) => {
    bodies.push(JSON.parse(String(init.body)) as SentBody);
    const turn = turns.shift();
    if (!turn) throw new Error("model called too often");
    if ("network" in turn) throw new TypeError("fetch failed");
    if ("status" in turn) {
      return new Response(JSON.stringify({ error: { code: turn.code } }), {
        status: turn.status,
        headers: { "retry-after": "0" },
      });
    }
    const message =
      "tools" in turn
        ? {
            role: "assistant",
            content: null,
            tool_calls: turn.tools.map((c, k) => ({
              id: `call_${k}`,
              type: "function",
              function: { name: c.name, arguments: JSON.stringify(c.args) },
            })),
          }
        : { role: "assistant", content: "text" in turn ? turn.text : JSON.stringify(turn.json) };
    return Response.json({ choices: [{ message }] });
  });
  vi.stubGlobal("fetch", fetchMock);
  return { fetchMock, bodies };
}

const run = () => draftBrief({} as Db, {} as Session, INCIDENT);

beforeEach(() => {
  calls.length = 0;
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("incident brief assistant", () => {
  it("investigates with the tools the model picks, then structures its draft", async () => {
    const { bodies } = scriptModel([
      { tools: [{ name: "place_history", args: { days: 7 } }] },
      { text: "Draft: four observers said vote buying." },
      { json: brief },
    ]);
    const result = await run();

    expect(result).toMatchObject({
      incidentId: INCIDENT,
      provider: "groq",
      model: "test-model",
      ...brief,
    });
    expect(calls.map((c) => c.name)).toEqual(["get_incident", "place_history"]);
    expect(result.steps.map((s) => s.tool)).toEqual(["get_incident", "place_history"]);
    // get_incident is pre-fetched, so the model isn't offered it again.
    expect(bodies[0]!.tools!.map((t) => t.function.name)).toEqual(["place_history"]);
    // The structuring call sees only the draft, with no tools.
    expect(bodies[2]!.tools).toBeUndefined();
    expect(bodies[2]!.response_format).toMatchObject({ type: "json_schema" });
    expect(bodies[2]!.messages.at(-1)!.content).toBe("Draft: four observers said vote buying.");
  });

  it("sends a malformed brief back once with the problems", async () => {
    const { bodies } = scriptModel([
      { text: "Draft." },
      { json: { summary: "" } },
      { json: brief },
    ]);
    const result = await run();
    expect(result.summary).toBe(brief.summary);
    expect(bodies[2]!.messages.at(-1)!.content).toContain("didn't match");
  });

  it("drops a type suggestion when the evidence fits the type", async () => {
    scriptModel([
      { text: "Draft." },
      {
        json: {
          ...brief,
          typeAssessment: { ...brief.typeAssessment, suggestedType: "vote_buying" },
        },
      },
    ]);
    expect((await run()).typeAssessment.suggestedType).toBeNull();
  });

  it("never asks the model for an outcome", async () => {
    const { bodies } = scriptModel([{ text: "Draft." }, { json: brief }]);
    const result = await run();
    expect(result).not.toHaveProperty("outcome");
    expect(JSON.stringify(bodies.map((b) => [b.tools, b.response_format]))).not.toMatch(
      /escalate|publish|dismiss/,
    );
  });

  it("waits out one rate limit, then retries", async () => {
    const { fetchMock } = scriptModel([
      { status: 429, code: "rate_limit_exceeded" },
      { text: "Draft." },
      { json: brief },
    ]);
    await expect(run()).resolves.toMatchObject({ summary: brief.summary });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("says the assistant is busy when the limit holds", async () => {
    scriptModel([
      { status: 429, code: "rate_limit_exceeded" },
      { status: 429, code: "rate_limit_exceeded" },
    ]);
    await expect(run()).rejects.toMatchObject({ code: "rate_limited" });
  });

  it("retries once when the connection drops", async () => {
    const { fetchMock } = scriptModel([{ network: true }, { text: "Draft." }, { json: brief }]);
    await expect(run()).resolves.toMatchObject({ summary: brief.summary });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("says it couldn't reach the assistant when the network stays down", async () => {
    scriptModel([{ network: true }, { network: true }]);
    await expect(run()).rejects.toMatchObject({ code: "unavailable" });
  });

  it("stops looking things up on the last turn", async () => {
    const lookup = { tools: [{ name: "place_history", args: { days: 1 } }] };
    const { bodies } = scriptModel([
      lookup,
      lookup,
      lookup,
      lookup,
      { text: "Draft." },
      { json: brief },
    ]);
    await run();
    expect(bodies[4]!.tool_choice).toBe("none");
  });
});

describe("briefProvider", () => {
  const base = {};
  it("prefers Azure OpenAI when it is fully configured", () => {
    expect(
      briefProvider({
        ...base,
        GROQ_API_KEY: "g",
        AZURE_OPENAI_ENDPOINT: "https://x.openai.azure.com",
        AZURE_OPENAI_API_KEY: "k",
        AZURE_OPENAI_DEPLOYMENT: "d",
      }),
    ).toBe("azure");
  });
  it("falls back to Groq, then to the practice brief", () => {
    expect(briefProvider({ ...base, GROQ_API_KEY: "g", AZURE_OPENAI_ENDPOINT: "https://x" })).toBe(
      "groq",
    );
    expect(briefProvider(base)).toBe("mock");
  });
  it("an explicit setting wins", () => {
    expect(briefProvider({ ...base, BRIEF_PROVIDER: "mock", GROQ_API_KEY: "g" })).toBe("mock");
  });
});
