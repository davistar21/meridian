import "server-only";
import { z } from "zod";

const booleanString = z
  .enum(["true", "false"])
  .default("false")
  .transform((v) => v === "true");

/** `FOO=` in an env file means unset, not "". */
const blankIsUnset = <T extends z.ZodType>(schema: T) =>
  z.preprocess((v) => (v === "" ? undefined : v), schema.optional());

const hhmm = z.string().regex(/^([01][0-9]|2[0-3]):[0-5][0-9]$/, "must be HH:MM (24-hour)");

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
    CLASSIFIER_PROVIDER: z.enum(["mock", "claude", "azure", "groq"]).default("mock"),
    /**
     * Incident-brief assistant. Unset: Azure OpenAI when AZURE_OPENAI_ENDPOINT is set,
     * else Groq when GROQ_API_KEY is set, else a labelled practice brief.
     */
    BRIEF_PROVIDER: blankIsUnset(z.enum(["groq", "azure", "mock"])),
    GROQ_API_KEY: blankIsUnset(z.string().min(1)),
    BRIEF_MODEL: z.string().min(1).default("openai/gpt-oss-120b"),
    /** Azure OpenAI / Foundry resource, e.g. https://meridian-ai.openai.azure.com */
    AZURE_OPENAI_ENDPOINT: blankIsUnset(z.url()),
    AZURE_OPENAI_API_KEY: blankIsUnset(z.string().min(1)),
    /** The deployment name (not the model name) created in the Foundry portal. */
    AZURE_OPENAI_DEPLOYMENT: blankIsUnset(z.string().min(1)),
    AUTH_DEV_LOGIN: booleanString,
    /** 32 bytes, base64url. Encrypts issuer (pseudonym-signing) private keys at rest. */
    ISSUER_KEY_ENC_KEY: z
      .string()
      .regex(/^[A-Za-z0-9_-]{43}$/, "must be 32 bytes as unpadded base64url")
      .optional(),
    /** Election window, Nigeria time (WAT, UTC+1, no daylight saving). Defaults: 06:00 on election day to 23:59 the next day. */
    ELECTION_WINDOW_OPENS: hhmm.default("06:00"),
    ELECTION_WINDOW_CLOSES: hhmm.default("23:59"),
    ELECTION_WINDOW_CLOSES_DAYS_AFTER: z.coerce.number().int().min(0).max(7).default(1),
    /** Reports filmed inside the window may still arrive this many days after it closes (no signal). */
    LATE_SUBMISSION_DAYS: z.coerce.number().int().min(0).max(30).default(7),
  })
  .refine((e) => !(e.NODE_ENV === "production" && e.AUTH_DEV_LOGIN), {
    message: "AUTH_DEV_LOGIN must be false in production",
    path: ["AUTH_DEV_LOGIN"],
  })
  .refine((e) => e.NODE_ENV !== "production" || e.ISSUER_KEY_ENC_KEY !== undefined, {
    message: "ISSUER_KEY_ENC_KEY is required in production",
    path: ["ISSUER_KEY_ENC_KEY"],
  })
  .refine((e) => e.BRIEF_PROVIDER !== "groq" || e.GROQ_API_KEY !== undefined, {
    message: "GROQ_API_KEY is required when BRIEF_PROVIDER=groq",
    path: ["GROQ_API_KEY"],
  })
  .refine(
    (e) =>
      e.BRIEF_PROVIDER !== "azure" ||
      (e.AZURE_OPENAI_ENDPOINT !== undefined &&
        e.AZURE_OPENAI_API_KEY !== undefined &&
        e.AZURE_OPENAI_DEPLOYMENT !== undefined),
    {
      message:
        "AZURE_OPENAI_ENDPOINT, AZURE_OPENAI_API_KEY and AZURE_OPENAI_DEPLOYMENT are required when BRIEF_PROVIDER=azure",
      path: ["AZURE_OPENAI_ENDPOINT"],
    },
  );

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
