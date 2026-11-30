import { z } from "zod";
import { IncidentType } from "../enums";
import { Id, IsoDateTime } from "../primitives";

/**
 * Public aggregate view (P2): counts per LGA, published with a delay, never
 * with locations. Safe to serve signed out.
 */
export const PublicSummaryQuery = z.object({
  stateId: Id.optional(),
});
export type PublicSummaryQuery = z.infer<typeof PublicSummaryQuery>;

export const PublicLgaSummary = z.object({
  lgaId: Id,
  lgaName: z.string(),
  stateId: Id,
  stateName: z.string(),
  incidentCount: z.number().int().min(0),
  byType: z.array(z.object({ type: IncidentType, count: z.number().int().min(0) })),
});
export type PublicLgaSummary = z.infer<typeof PublicLgaSummary>;

export const PublicSummaryResponse = z.object({
  asOf: IsoDateTime,
  delayedByHours: z.number().int().min(1),
  items: z.array(PublicLgaSummary),
});
export type PublicSummaryResponse = z.infer<typeof PublicSummaryResponse>;
