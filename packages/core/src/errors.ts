import { z } from "zod";

export const ErrorCode = z.enum([
  "bad_request",
  "unauthenticated",
  "forbidden",
  "not_found",
  "conflict",
  "rate_limited",
  "verification_failed",
  "internal",
  /** A service we depend on (e.g. the brief model) is down or timed out. */
  "unavailable",
]);
export type ErrorCode = z.infer<typeof ErrorCode>;

/** Every API error has this shape. */
export const ErrorEnvelope = z.object({
  error: z.object({
    code: ErrorCode,
    message: z.string(),
    requestId: z.string(),
    details: z.unknown().optional(),
  }),
});
export type ErrorEnvelope = z.infer<typeof ErrorEnvelope>;

export const HTTP_STATUS: Record<ErrorCode, number> = {
  bad_request: 400,
  unauthenticated: 401,
  forbidden: 403,
  not_found: 404,
  conflict: 409,
  rate_limited: 429,
  verification_failed: 422,
  internal: 500,
  unavailable: 503,
};
