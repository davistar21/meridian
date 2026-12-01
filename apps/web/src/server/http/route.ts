import "server-only";
import { randomUUID } from "node:crypto";
import { HTTP_STATUS, type ErrorEnvelope } from "@meridian/core";
import { ZodError, type z } from "zod";
import { logger, type Logger } from "../logger";
import { assertSameOrigin } from "./csrf";
import { ApiError } from "./errors";

export interface RouteContext<P> {
  req: Request;
  params: P;
  requestId: string;
  log: Logger;
}

type Handler<P> = (ctx: RouteContext<P>) => Promise<Response | unknown>;

/**
 * Wrap every route handler with this. It assigns a request ID, gives you a
 * child logger, and turns thrown errors into the standard error envelope.
 * Return a plain object to send it as JSON with status 200, or a Response.
 *
 * Never read the client IP or user agent here or anywhere in the server:
 * observers' safety depends on us not having them.
 */
export function route<P = Record<string, never>>(handler: Handler<P>) {
  return async (req: Request, segment: { params: Promise<P> }): Promise<Response> => {
    const requestId = randomUUID();
    const url = new URL(req.url);
    const log = logger.child({ requestId, method: req.method, path: url.pathname });
    const started = performance.now();
    let response: Response;
    try {
      assertSameOrigin(req);
      const params = segment?.params ? await segment.params : ({} as P);
      const result = await handler({ req, params, requestId, log });
      response = result instanceof Response ? result : Response.json(result);
    } catch (err) {
      response = toErrorResponse(err, requestId, log);
    }
    response.headers.set("x-request-id", requestId);
    response.headers.set("cache-control", "no-store");
    log.info(
      { status: response.status, ms: Math.round(performance.now() - started) },
      "request done",
    );
    return response;
  };
}

function toErrorResponse(err: unknown, requestId: string, log: Logger): Response {
  let body: ErrorEnvelope;
  if (err instanceof ApiError) {
    body = { error: { code: err.code, message: err.message, requestId, details: err.details } };
  } else if (err instanceof ZodError) {
    body = {
      error: {
        code: "bad_request",
        message: "Request failed validation",
        requestId,
        details: err.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
      },
    };
  } else {
    log.error({ err }, "unhandled error");
    body = { error: { code: "internal", message: "Something went wrong", requestId } };
  }
  return Response.json(body, { status: HTTP_STATUS[body.error.code] });
}

/** Parse the query string with a contract schema. Throws a ZodError (→ 400) on failure. */
export function parseQuery<T extends z.ZodType>(req: Request, schema: T): z.infer<T> {
  const params = Object.fromEntries(new URL(req.url).searchParams);
  return schema.parse(params);
}

/** Parse a JSON body with a contract schema. */
export async function parseBody<T extends z.ZodType>(req: Request, schema: T): Promise<z.infer<T>> {
  let json: unknown;
  try {
    json = await req.json();
  } catch {
    throw new ApiError("bad_request", "Body must be valid JSON");
  }
  return schema.parse(json);
}
