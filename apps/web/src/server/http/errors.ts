import type { ErrorCode } from "@meridian/core";

/** Throw this from services; the route wrapper turns it into the error envelope. */
export class ApiError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export const notFound = (what: string) => new ApiError("not_found", `${what} not found`);
export const forbidden = () => new ApiError("forbidden", "You don't have access to this");
export const unauthenticated = () => new ApiError("unauthenticated", "Sign in required");
export const conflict = (message: string) => new ApiError("conflict", message);
