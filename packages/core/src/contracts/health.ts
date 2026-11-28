import { z } from "zod";

/** GET /api/health */
export const HealthResponse = z.object({
  status: z.enum(["ok", "degraded"]),
  checks: z.object({
    database: z.enum(["ok", "down"]),
    blob: z.enum(["ok", "down"]),
  }),
  version: z.string(),
});
export type HealthResponse = z.infer<typeof HealthResponse>;
