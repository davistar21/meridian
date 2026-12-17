import "server-only";
import { env, type Env } from "../env";
import { ApiError } from "../http/errors";
import { logger } from "../logger";

/** Chat completions for every assistant in the app: Azure OpenAI or Groq, same request shape. */

export interface ChatMessage {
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

export type LiveProvider = "groq" | "azure";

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
export function briefModel(provider: LiveProvider | "mock"): string {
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
      // The models new Azure customers can deploy (GPT-5.4 family) reject `temperature`
      // and `max_tokens`. No hidden reasoning: it would eat our short time limits.
      body: { model: e.AZURE_OPENAI_DEPLOYMENT, reasoning_effort: "none" },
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
export async function chat(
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
        "model unreachable",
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
    logger.warn({ status: res.status, providerError: code, attempt }, "model request failed");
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

/** A model's JSON text as an object; anything else becomes {} and fails validation later. */
export function parseArgs(raw: string): Record<string, unknown> {
  try {
    const v: unknown = JSON.parse(raw || "{}");
    return v && typeof v === "object" ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}
