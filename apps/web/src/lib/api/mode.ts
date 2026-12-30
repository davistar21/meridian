/**
 * Which endpoints are served by local mocks instead of the backend.
 *
 * NEXT_PUBLIC_API_MOCKS takes "none" (default), "all", an owner ("noah",
 * "demilade"), endpoint keys ("reports.submit"), or a comma list of those.
 * Screens never check this: the API client does.
 */
export const ENDPOINT_OWNERS = {
  "health.get": "demilade",
  "auth.login": "demilade",
  "auth.logout": "demilade",
  "auth.me": "demilade",
  "users.list": "demilade",
  "users.create": "demilade",
  "users.update": "demilade",
  "geo.importPollingUnits": "demilade",
  "webhooks.list": "demilade",
  "webhooks.create": "demilade",
  "webhooks.update": "demilade",
  "webhooks.remove": "demilade",
  "webhooks.test": "demilade",
  "webhooks.deliveries": "demilade",
  "geo.states": "demilade",
  "geo.lgas": "demilade",
  "geo.wards": "demilade",
  "geo.pollingUnits": "demilade",
  "geo.locate": "demilade",
  "geo.places": "demilade",
  "incidents.list": "demilade",
  "incidents.get": "demilade",
  "incidents.review": "demilade",
  "incidents.submitReview": "demilade",
  "incidents.brief": "demilade",
  "safetyAlerts.raise": "demilade",
  "safetyAlerts.list": "demilade",
  "safetyAlerts.handled": "demilade",
  "public.summary": "demilade",
  "voter.ask": "demilade",
  "voter.check": "demilade",
  "voter.claims": "demilade",
  "voter.reviewClaim": "demilade",
  "voter.removeClaim": "demilade",
  "observers.register": "noah",
  "observers.registerBatch": "noah",
  "enrolmentSessions.list": "noah",
  "enrolmentSessions.create": "noah",
  "enrolmentSessions.get": "noah",
  "enrolmentSessions.close": "noah",
  "enrolmentSessions.join": "noah",
  "enrolmentRequests.create": "noah",
  "enrolmentRequests.decide": "noah",
  "enrolmentRequests.status": "noah",
  "custodianKeys.list": "noah",
  "enrolment.create": "noah",
  "pseudonyms.redeem": "noah",
  "issuerKeys.get": "noah",
  "uploads.create": "noah",
  "reports.submit": "noah",
  "evidence.create": "noah",
  "evidence.get": "noah",
  "evidence.sign": "noah",
  "accessLog.list": "noah",
} as const;

export type EndpointKey = keyof typeof ENDPOINT_OWNERS;
export type Owner = (typeof ENDPOINT_OWNERS)[EndpointKey];

export function parseMockSetting(value: string | undefined): Set<string> {
  return new Set(
    (value ?? "none")
      .split(",")
      .map((s) => s.trim())
      .filter((s) => s && s !== "none"),
  );
}

export function isMocked(
  key: EndpointKey,
  setting: string | undefined = process.env.NEXT_PUBLIC_API_MOCKS,
): boolean {
  const on = parseMockSetting(setting);
  return on.has("all") || on.has(key) || on.has(ENDPOINT_OWNERS[key]);
}
