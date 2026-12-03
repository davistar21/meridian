import "server-only";

/** No locations, media keys, pseudonyms or other PII in the custody event. */
export interface IncidentAccessEvent {
  actorUserId: string;
  action: "view_incident_location" | "view_incident_media";
  subject: { incidentId: string; reportId?: string };
}

/**
 * CUSTODY SEAM. Every precise incident location and every media URL is a
 * privileged view, so the call sites are correct before Noah's append-only
 * `recordAccess()` lands (docs/noah.md, due 3 Dec). Until then this is a
 * deliberate no-op rather than a second ad-hoc audit trail.
 *
 * TODO(custody): replace the body with Noah's recordAccess() and remove this
 * note. Tracked in docs/demilade.md.
 */
export async function recordIncidentAccess(event: IncidentAccessEvent): Promise<void> {
  void event;
}
