import { z } from "zod";
import { Id, IsoDateTime } from "../primitives";
import { PseudonymCredential } from "./accreditation";

/**
 * POST /api/safety-alerts   (no session; pseudonym credential required)
 * Sent when an observer opens the app with the safety PIN. Carries no
 * location and no note. One alert per pseudonym; typing the PIN again after
 * staff handled it opens the alert again.
 */
export const RaiseSafetyAlertRequest = z.object({
  credential: PseudonymCredential,
  /** When the PIN was typed. The phone may have been offline since. */
  openedAt: IsoDateTime,
});
export type RaiseSafetyAlertRequest = z.infer<typeof RaiseSafetyAlertRequest>;
export const RaiseSafetyAlertResponse = z.object({ ok: z.literal(true) });
export type RaiseSafetyAlertResponse = z.infer<typeof RaiseSafetyAlertResponse>;

/** An open alert as staff see it. Nothing here says who the observer is. */
export const SafetyAlert = z.object({
  id: Id,
  wardName: z.string(),
  openedAt: IsoDateTime,
  /**
   * The place named in this observer's latest report. Null when they sent
   * none; absent for roles that only see wards.
   */
  lastPlaceName: z.string().nullable().optional(),
});
export type SafetyAlert = z.infer<typeof SafetyAlert>;

/** GET /api/safety-alerts (volunteer, vetted analyst, admin): not yet handled, newest first. */
export const ListSafetyAlertsResponse = z.object({ items: z.array(SafetyAlert) });
export type ListSafetyAlertsResponse = z.infer<typeof ListSafetyAlertsResponse>;

/** POST /api/safety-alerts/:id/handled (vetted analyst, admin). */
export const HandleSafetyAlertResponse = z.object({ ok: z.literal(true) });
export type HandleSafetyAlertResponse = z.infer<typeof HandleSafetyAlertResponse>;
