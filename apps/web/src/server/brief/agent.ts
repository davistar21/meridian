import "server-only";
import { IncidentBrief, IncidentType, type BriefStep } from "@meridian/core";
import { z } from "zod";
import type { Session } from "../auth/session";
import type { Db } from "../db/connect";
import { env, type Env } from "../env";
import { ApiError } from "../http/errors";
import { logger } from "../logger";
import { bindTools, toolSpecs } from "./tools";

/**
 * The incident-brief assistant, in two phases:
 *
 * 1. Investigate: a tool-using loop. The model gets the incident's facts and
 *    decides what else to look up (a report's checks, the place's history,
 *    the ward's activity) until it writes its draft.
 * 2. Structure: one more call turns that draft into the brief's shape with
 *    JSON-schema output. It may only restate the draft.
 *
 * It can't change anything: every tool is a read, and the brief has no
 * outcome field. The analyst still answers the review questions.
 */

const MAX_TURNS = 5;
const TIMEOUT_MS = 45_000;

const RULES = `Rules:
- Use only facts from the incident and the tools. Never invent numbers, names, places or events.
- You cannot see any photo or video. Say what observers reported ("4 observers said vote buying"), never what media shows or contains, and never describe events beyond the type the observers chose.
- You do not decide outcomes (escalate, publish, legal, record, dismiss) and must not recommend one. The analyst decides.
- Say plainly when evidence is thin or conflicting. A flagged check is a reason to look closer, not proof of fakery.
- Be politically neutral. Never mention parties or candidates.
- Observers are anonymous by design. Never ask or speculate about who they are, their affiliations or their motives.
- Automated checks inform; they don't prove. Say "passed the checks", never "verified", "authentic" or "genuine".
- Plain English, short sentences.
- Incident types: ${IncidentType.options.join(", ")}.`;

const INVESTIGATE = `You help a trained election-observation analyst in Nigeria triage one incident.
The incident's facts are in the first message. Look more up with tools; call several at once when you can. Look at the checks of any report whose authenticity is flag or inconclusive. Check the place's recent history and the ward's activity when it could change how the incident reads.
When you have enough, write a short draft brief: a summary, whether the evidence fits the incident's type (and which type if not), up to 6 points each tagged with its source (reports, checks, place_history or ward_activity), and up to 4 things a human should check before deciding.
${RULES}`;

const STRUCTURE = `Turn the analyst's draft brief into JSON matching the schema. Restate only what the draft says; add nothing. Each point under 40 words.
${RULES}`;

const BriefFields = IncidentBrief.pick({
  summary: true,
  typeAssessment: true,
  points: true,
  openQuestions: true,
});
// Providers don't need the "$schema" header; dropping it saves tokens.
const briefSchema = (({ $schema: _drop, ...rest }) => rest)(z.toJSONSchema(BriefFields));

interface ChatMessage {
  role: "system" | "user" | "assistant" | "tool";
  content: string | null;
  tool_calls?: { id: string; type: "function"; function: { name: string; arguments: string } }[];
  tool_call_id?: string;
}

const sleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal.addEventListener("abort", () => (clearTimeout(t), reject(signal.reason)), {
      once: true,
    });
  });

const busy = () => new ApiError("rate_limited", "The assistant is busy. Try again in a minute.");

type LiveProvider = "groq" | "azure";

/** Which provider drafts briefs: explicit setting, else Azure OpenAI, else Groq, else practice. */
type ProviderSettings = Pick<
  Env,
  | "BRIEF_PROVIDER"
  | "GROQ_API_KEY"
  | "AZURE_OPENAI_ENDPOINT"
  | "AZURE_OPENAI_API_KEY"
  | "AZURE_OPENAI_DEPLOYMENT"
>;

export function briefProvider(e: ProviderSettings = env()): LiveProvider | "mock" {
  if (e.BRIEF_PROVIDER) return e.BRIEF_PROVIDER;
  if (e.AZURE_OPENAI_ENDPOINT && e.AZURE_OPENAI_API_KEY && e.AZURE_OPENAI_DEPLOYMENT)
    return "azure";
  return e.GROQ_API_KEY ? "groq" : "mock";
}

/** The model name shown on the brief. On Azure the deployment name stands in for it. */
function briefModel(provider: LiveProvider | "mock"): string {
  const e = env();
  return provider === "azure" ? (e.AZURE_OPENAI_DEPLOYMENT ?? "azure") : e.BRIEF_MODEL;
}

/** Both providers speak the OpenAI chat-completions shape; only the address, key and extras differ. */
function target(provider: LiveProvider) {
  const e = env();
  if (provider === "azure") {
    return {
      // Azure OpenAI v1 API: the deployment name goes in `model`; no api-version needed.
      url: `${(e.AZURE_OPENAI_ENDPOINT ?? "").replace(/\/+$/, "")}/openai/v1/chat/completions`,
      headers: { "api-key": e.AZURE_OPENAI_API_KEY ?? "" } as Record<string, string>,
      body: { model: e.AZURE_OPENAI_DEPLOYMENT, temperature: 0.2 },
    };
  }
  return {
    url: "https://api.groq.com/openai/v1/chat/completions",
    headers: { authorization: `Bearer ${e.GROQ_API_KEY}` } as Record<string, string>,
    // Short private reasoning keeps each brief inside free-tier token limits.
    body: { model: e.BRIEF_MODEL, temperature: 0.2, reasoning_effort: "low" },
  };
}

/**
 * One model call. Rate limits (429) get one wait-and-retry (if the wait is
 * short); a turn the provider rejects as malformed is retried.
 */
async function chat(
  provider: LiveProvider,
  messages: ChatMessage[],
  options: Record<string, unknown>,
  signal: AbortSignal,
): Promise<ChatMessage> {
  const t = target(provider);
  for (let attempt = 0; attempt < 3; attempt++) {
    let res: Response;
    try {
      res = await fetch(t.url, {
        method: "POST",
        signal,
        headers: { ...t.headers, "content-type": "application/json" },
        body: JSON.stringify({ ...t.body, messages, ...options }),
      });
    } catch (err) {
      // A dropped or timed-out connection, not a provider answer. Retry once,
      // unless our own overall time limit is what stopped it.
      if (signal.aborted)
        throw new ApiError("unavailable", "The assistant took too long. Try again.");
      logger.warn(
        { attempt, reason: err instanceof Error ? err.message : "unknown" },
        "brief model unreachable",
      );
      if (attempt === 0) continue;
      break;
    }
    if (res.ok) {
      const json = (await res.json()) as { choices?: { message?: ChatMessage }[] };
      const message = json.choices?.[0]?.message;
      if (!message) break;
      return {
        role: "assistant",
        content: message.content ?? null,
        ...(message.tool_calls?.length ? { tool_calls: message.tool_calls } : {}),
      };
    }
    // The message can echo our prompt; log only the provider's error code.
    const code = await res
      .json()
      .then((j: { error?: { code?: string; type?: string } }) => j.error?.code ?? j.error?.type)
      .catch(() => undefined);
    logger.warn({ status: res.status, providerError: code, attempt }, "brief model request failed");
    if (res.status === 429) {
      const header = Number(res.headers.get("retry-after") ?? Number.NaN);
      const wait = Number.isFinite(header) && header >= 0 ? header : 10;
      if (attempt > 0 || wait > 20) throw busy();
      await sleep(wait * 1000, signal);
      continue;
    }
    if (res.status === 400 && (code === "tool_use_failed" || code === "json_validate_failed")) {
      continue;
    }
    break;
  }
  throw new ApiError("unavailable", "The assistant couldn't be reached. Try again.");
}

function parseArgs(raw: string): Record<string, unknown> {
  try {
    const v: unknown = JSON.parse(raw || "{}");
    return v && typeof v === "object" ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export async function draftBrief(
  db: Db,
  session: Session,
  incidentId: string,
): Promise<IncidentBrief> {
  const tools = bindTools(db, session, incidentId);
  // 404s and access errors surface before any model call.
  const incident = await tools.load();
  const provider = briefProvider();
  // The facts go in up front: one round trip fewer, which matters under
  // free-tier token-per-minute limits.
  const facts = await tools.call("get_incident", {});
  if (provider === "mock") return practiceBrief(incidentId, facts);

  const steps: BriefStep[] = [{ tool: "get_incident", asked: facts.asked, found: facts.found }];
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  const lookups = toolSpecs()
    .filter((t) => t.name !== "get_incident")
    .map((t) => ({ type: "function", function: t }));

  // Phase 1: investigate.
  const messages: ChatMessage[] = [
    { role: "system", content: INVESTIGATE },
    {
      role: "user",
      content: `Brief me on incident ${incident.id}. Facts: ${JSON.stringify(facts.data)}`,
    },
  ];
  let draft: string | null = null;
  for (let turn = 0; turn < MAX_TURNS && draft === null; turn++) {
    const last = turn === MAX_TURNS - 1;
    const reply = await chat(
      provider,
      messages,
      { tools: lookups, tool_choice: last ? "none" : "auto" },
      signal,
    );
    messages.push(reply);
    if (!reply.tool_calls) {
      draft = reply.content?.trim() || null;
      break;
    }
    for (const call of reply.tool_calls) {
      const result = await tools.call(call.function.name, parseArgs(call.function.arguments));
      if (steps.length < 12) {
        steps.push({ tool: call.function.name, asked: result.asked, found: result.found });
      }
      messages.push({ role: "tool", tool_call_id: call.id, content: JSON.stringify(result.data) });
    }
  }
  if (!draft) throw new ApiError("unavailable", "The assistant didn't finish a brief. Try again.");

  // Phase 2: structure. One retry with the validation problems if needed.
  const structure: ChatMessage[] = [
    { role: "system", content: STRUCTURE },
    { role: "user", content: draft },
  ];
  for (let attempt = 0; attempt < 2; attempt++) {
    const reply = await chat(
      provider,
      structure,
      {
        response_format: {
          type: "json_schema",
          json_schema: { name: "incident_brief", schema: briefSchema },
        },
      },
      signal,
    );
    const parsed = BriefFields.safeParse(parseArgs(reply.content ?? ""));
    if (parsed.success) {
      const { typeAssessment: a, ...rest } = parsed.data;
      return IncidentBrief.parse({
        incidentId,
        provider,
        model: briefModel(provider),
        generatedAt: new Date().toISOString(),
        ...rest,
        // A suggestion only makes sense when the evidence doesn't fit.
        typeAssessment: { ...a, suggestedType: a.fitsType ? null : a.suggestedType },
        steps,
      });
    }
    structure.push(reply, {
      role: "user",
      content: `That didn't match the schema: ${JSON.stringify(parsed.error.issues.slice(0, 5))}. Fix it.`,
    });
  }
  throw new ApiError("unavailable", "The assistant didn't finish a brief. Try again.");
}

/** No model configured: a fixed brief built from the facts, labelled as practice in the UI. */
function practiceBrief(
  incidentId: string,
  facts: { data: unknown; asked: string; found: string },
): IncidentBrief {
  const d = facts.data as { witnesses: number; duress: boolean };
  return {
    incidentId,
    provider: "mock",
    model: "none",
    generatedAt: new Date().toISOString(),
    summary: `Practice brief (no AI model configured). ${facts.found}.`,
    typeAssessment: {
      fitsType: true,
      suggestedType: null,
      why: "Not assessed: no model configured.",
    },
    points: [
      {
        text: `${d.witnesses} witness${d.witnesses === 1 ? "" : "es"} reported this.`,
        basis: "reports",
      },
      ...(d.duress
        ? [{ text: "At least one report was sent under duress.", basis: "reports" as const }]
        : []),
    ],
    openQuestions: [],
    steps: [{ tool: "get_incident", asked: facts.asked, found: facts.found }],
  };
}
