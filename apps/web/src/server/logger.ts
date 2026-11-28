import "server-only";
import pino from "pino";

/**
 * Keys that must never reach a log line, at any nesting depth we log.
 * Observer safety depends on this: add to it, never remove from it.
 */
export const REDACTED_KEYS = [
  "name",
  "fullName",
  "phone",
  "nin",
  "email",
  "ip",
  "ipAddress",
  "userAgent",
  "lat",
  "lng",
  "location",
  "point",
  "pseudonym",
  "credential",
  "signature",
  "token",
  "code",
  "password",
  "authorization",
  "cookie",
  "identity",
] as const;

const DEPTH = 4;

function redactPaths(): string[] {
  const paths: string[] = [];
  for (const key of REDACTED_KEYS) {
    for (let d = 0; d < DEPTH; d++) paths.push([...Array<string>(d).fill("*"), key].join("."));
  }
  return paths;
}

export function createLogger(options: { level?: string; destination?: pino.DestinationStream }) {
  return pino(
    {
      level: options.level ?? "info",
      base: { service: "web" },
      redact: { paths: redactPaths(), censor: "[redacted]" },
      timestamp: pino.stdTimeFunctions.isoTime,
    },
    options.destination,
  );
}

export const logger = createLogger({ level: process.env.LOG_LEVEL ?? "info" });
export type Logger = pino.Logger;
