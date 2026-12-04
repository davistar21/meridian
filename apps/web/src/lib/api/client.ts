import { ErrorEnvelope, type ErrorCode } from "@meridian/core";
import type { z } from "zod";
import { isMocked, type EndpointKey } from "./mode";

export type ApiFailureKind = "api" | "network" | "contract";

/** Every failure from the API layer is one of these, so screens handle one type. */
export class ApiRequestError extends Error {
  constructor(
    readonly kind: ApiFailureKind,
    message: string,
    readonly info: {
      code?: ErrorCode;
      status?: number;
      requestId?: string;
      details?: unknown;
    } = {},
  ) {
    super(message);
    this.name = "ApiRequestError";
  }

  get isOffline() {
    return this.kind === "network";
  }
}

export interface ApiResult<T> {
  data: T;
  /** True when the data came from a mock: ours, or the backend's (x-meridian-mock). */
  mocked: boolean;
}

export interface CallOptions {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  query?: Record<string, string | number | boolean | undefined>;
  body?: unknown;
  signal?: AbortSignal;
  /** Served instead of the network when this endpoint is mocked. */
  mock?: () => unknown | Promise<unknown>;
}

const TIMEOUT_MS = 15_000;
const MOCK_LATENCY_MS = 250;

/**
 * Call one endpoint and validate the response with its contract. Same-origin
 * only: staff sessions are HttpOnly cookies the browser sends by itself, and
 * the server's Origin check covers CSRF. Never pass tokens or personal data in
 * `query`; it ends up in URLs.
 */
export async function call<S extends z.ZodType>(
  key: EndpointKey,
  schema: S,
  path: string,
  options: CallOptions = {},
): Promise<ApiResult<z.infer<S>>> {
  if (isMocked(key)) {
    if (!options.mock) throw new ApiRequestError("network", `No mock for ${key}`);
    await new Promise((r) => setTimeout(r, MOCK_LATENCY_MS));
    return { data: parseOrThrow(schema, await options.mock(), key), mocked: true };
  }

  const url = withQuery(path, options.query);
  const signals = [AbortSignal.timeout(TIMEOUT_MS), options.signal].filter(
    (s): s is AbortSignal => s !== undefined,
  );

  let res: Response;
  try {
    res = await fetch(url, {
      method: options.method ?? "GET",
      credentials: "same-origin",
      cache: "no-store",
      headers: {
        accept: "application/json",
        ...(options.body !== undefined ? { "content-type": "application/json" } : {}),
      },
      ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
      signal: AbortSignal.any(signals),
    });
  } catch (err) {
    if (options.signal?.aborted) throw err;
    throw new ApiRequestError("network", "Couldn't reach Meridian. Check your connection.");
  }

  const json: unknown = await res.json().catch(() => undefined);

  if (!res.ok) {
    const envelope = ErrorEnvelope.safeParse(json);
    if (envelope.success) {
      const { code, message, requestId, details } = envelope.data.error;
      throw new ApiRequestError("api", message, { code, status: res.status, requestId, details });
    }
    throw new ApiRequestError("api", "Something went wrong", { status: res.status });
  }

  return {
    data: parseOrThrow(schema, json, key),
    mocked: res.headers.get("x-meridian-mock") === "1",
  };
}

function parseOrThrow<S extends z.ZodType>(schema: S, value: unknown, key: string): z.infer<S> {
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    throw new ApiRequestError("contract", `Unexpected response from ${key}`, {
      details: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`),
    });
  }
  return parsed.data;
}

export function withQuery(path: string, query?: CallOptions["query"]): string {
  if (!query) return path;
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) if (v !== undefined) params.set(k, String(v));
  const qs = params.toString();
  return qs ? `${path}?${qs}` : path;
}
