import "server-only";
import { recordAccess } from "../custody/service";
import { getDb } from "../db/client";

/** No locations, media keys, pseudonyms or other PII in the custody event. */
export interface IncidentAccessEvent {
  actorUserId: string;
  action: "view_incident_location" | "view_incident_media";
  subject: { incidentId: string; reportId?: string };
}

/**
 * Every precise incident location and every media URL is a privileged view,
 * so each one is written to the append-only custody log.
 */
export async function recordIncidentAccess(event: IncidentAccessEvent): Promise<void> {
  const { incidentId, reportId } = event.subject;
  await recordAccess(getDb(), {
    actorUserId: event.actorUserId,
    action: event.action,
    subject: reportId === undefined ? { incidentId } : { incidentId, reportId },
  });
}
