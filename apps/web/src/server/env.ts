import "server-only";
import { z } from "zod";

const booleanString = z
  .enum(["true", "false"])
  .default("false")
  .transform((v) => v === "true");

const EnvSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    LOG_LEVEL: z
      .enum(["silent", "fatal", "error", "warn", "info", "debug", "trace"])
      .default("info"),
    APP_VERSION: z.string().default("dev"),
    DATABASE_URL: z.url(),
    BLOB_CONNECTION_STRING: z.string().min(1),
    BLOB_CONTAINER: z.string().min(3).default("evidence"),
    CLASSIFIER_PROVIDER: z.enum(["mock", "claude"]).default("mock"),
    AUTH_DEV_LOGIN: booleanString,
    /** 32 bytes, base64url. Encrypts issuer (pseudonym-signing) private keys at rest. */
    ISSUER_KEY_ENC_KEY: z
      .string()
      .regex(/^[A-Za-z0-9_-]{43}$/, "must be 32 bytes as unpadded base64url")
      .optional(),
  })
  .refine((e) => !(e.NODE_ENV === "production" && e.AUTH_DEV_LOGIN), {
    message: "AUTH_DEV_LOGIN must be false in production",
    path: ["AUTH_DEV_LOGIN"],
  })
  .refine((e) => e.NODE_ENV !== "production" || e.ISSUER_KEY_ENC_KEY !== undefined, {
    message: "ISSUER_KEY_ENC_KEY is required in production",
    path: ["ISSUER_KEY_ENC_KEY"],
  });

export type Env = z.infer<typeof EnvSchema>;

let cached: Env | undefined;

/**
 * Validated environment. Parsed on first use (not at import) so `next build`
 * doesn't need runtime secrets; any missing or invalid variable throws with
 * every problem listed.
 */
export function env(): Env {
  if (cached) return cached;
  const parsed = EnvSchema.safeParse(process.env);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((i) => `  ${i.path.join(".")}: ${i.message}`);
    throw new Error(`Invalid environment:\n${problems.join("\n")}`);
  }
  cached = parsed.data;
  return cached;
}

/** For tests only. */
export function parseEnv(source: Record<string, string | undefined>): Env {
  return EnvSchema.parse(source);
}
