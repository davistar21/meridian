import {
  AskResponse,
  CheckClaimResponse,
  ImportPollingUnitsResponse,
  ListVoterClaimsResponse,
  VoterClaim,
  type ImportPollingUnitsRequest,
  type ReviewVoterClaimRequest,
  type VoterRequest,
  CreateWebhookResponse,
  ListWebhookDeliveriesResponse,
  ListWebhooksResponse,
  Webhook,
  type CreateWebhookRequest,
  type UpdateWebhookRequest,
} from "@meridian/core";
import {
  CreateEnrolmentCodeResponse,
  CreateEnrolmentRequestResponse,
  EnrolmentRequestStatusResponse,
  EnrolmentRequestView,
  EnrolmentSessionDetail,
  EnrolmentSessionSummary,
  JoinEnrolmentSessionResponse,
  ListEnrolmentSessionsResponse,
  RegisterObserversBatchResponse,
  type CreateEnrolmentRequestRequest,
  type CreateEnrolmentSessionRequest,
  type JoinEnrolmentSessionRequest,
  type RegisterObserversBatchRequest,
  CreateEvidencePackResponse,
  CreateUploadResponse,
  CreateUserResponse,
  EvidencePack,
  HealthResponse,
  IncidentDetail,
  IssuerKeyResponse,
  ListCustodianKeysResponse,
  ListIncidentsResponse,
  ListLgasResponse,
  ListPollingUnitsResponse,
  ListStatesResponse,
  ListAccessLogResponse,
  ListUsersResponse,
  type ListAccessLogQuery,
  ListWardsResponse,
  LocateResponse,
  LoginResponse,
  LogoutResponse,
  MeResponse,
  PublicSummaryResponse,
  HandleSafetyAlertResponse,
  ListSafetyAlertsResponse,
  RaiseSafetyAlertResponse,
  type RaiseSafetyAlertRequest,
  RedeemPseudonymResponse,
  RegisterObserverResponse,
  SearchPlacesResponse,
  ReviewIncidentResponse,
  SubmitReportResponse,
  SubmitReviewResponse,
  IncidentBrief,
  UpdateUserResponse,
  type CreateEnrolmentCodeRequest,
  type CreateUploadRequest,
  type CreateUserRequest,
  type ListIncidentsQuery,
  type LoginRequest,
  type RedeemPseudonymRequest,
  type RegisterObserverRequest,
  type SearchPlacesQuery,
  type ReviewIncidentRequest,
  type SignCertificateRequest,
  type SubmitReportRequest,
  type SubmitReviewRequest,
  type UpdateUserRequest,
} from "@meridian/core";
import { z } from "zod";
import { call } from "./client";
import * as auth from "./mocks/auth";
import * as geo from "./mocks/geo";
import * as incidents from "./mocks/incidents";
import * as noah from "./mocks/noah";
import * as safety from "./mocks/safety";

type In<T extends z.ZodType> = z.input<T>;
const seg = (id: string) => encodeURIComponent(id);

/**
 * Every backend call the frontend makes. Screens import `api` and nothing
 * else from this folder. Each response is checked against its contract.
 */
export const api = {
  health: () => call("health.get", HealthResponse, "/api/health"),

  auth: {
    login: (body: In<typeof LoginRequest>) =>
      call("auth.login", LoginResponse, "/api/auth/login", {
        method: "POST",
        body,
        mock: () => auth.mockLogin(body),
      }),
    logout: () =>
      call("auth.logout", LogoutResponse, "/api/auth/logout", {
        method: "POST",
        mock: auth.mockLogout,
      }),
    me: () =>
      call("auth.me", MeResponse, "/api/auth/me", { mock: () => ({ user: auth.MOCK_STAFF }) }),
  },

  users: {
    list: () => call("users.list", ListUsersResponse, "/api/users"),
    create: (body: In<typeof CreateUserRequest>) =>
      call("users.create", CreateUserResponse, "/api/users", { method: "POST", body }),
    update: (id: string, body: In<typeof UpdateUserRequest>) =>
      call("users.update", UpdateUserResponse, `/api/users/${seg(id)}`, { method: "PATCH", body }),
  },

  voter: {
    ask: (body: VoterRequest) =>
      call("voter.ask", AskResponse, "/api/voter/ask", { method: "POST", body }),
    check: (body: VoterRequest) =>
      call("voter.check", CheckClaimResponse, "/api/voter/check", { method: "POST", body }),
    claims: () => call("voter.claims", ListVoterClaimsResponse, "/api/voter/claims"),
    reviewClaim: (id: string, body: ReviewVoterClaimRequest) =>
      call("voter.reviewClaim", VoterClaim, `/api/voter/claims/${seg(id)}/review`, {
        method: "POST",
        body,
      }),
    removeClaim: (id: string) =>
      call("voter.removeClaim", z.object({ ok: z.literal(true) }), `/api/voter/claims/${seg(id)}`, {
        method: "DELETE",
      }),
  },
  webhooks: {
    list: () => call("webhooks.list", ListWebhooksResponse, "/api/webhooks"),
    create: (body: In<typeof CreateWebhookRequest>) =>
      call("webhooks.create", CreateWebhookResponse, "/api/webhooks", { method: "POST", body }),
    update: (id: string, body: In<typeof UpdateWebhookRequest>) =>
      call("webhooks.update", Webhook, `/api/webhooks/${seg(id)}`, { method: "PATCH", body }),
    remove: (id: string) =>
      call("webhooks.remove", z.object({ ok: z.literal(true) }), `/api/webhooks/${seg(id)}`, {
        method: "DELETE",
      }),
    test: (id: string) =>
      call("webhooks.test", z.object({ deliveryId: z.string() }), `/api/webhooks/${seg(id)}/test`, {
        method: "POST",
      }),
    deliveries: (id: string) =>
      call(
        "webhooks.deliveries",
        ListWebhookDeliveriesResponse,
        `/api/webhooks/${seg(id)}/deliveries`,
      ),
  },

  accessLog: {
    list: (query: Partial<ListAccessLogQuery> = {}) =>
      call("accessLog.list", ListAccessLogResponse, "/api/access-log", { query }),
  },

  geo: {
    importPollingUnits: (body: In<typeof ImportPollingUnitsRequest>) =>
      call("geo.importPollingUnits", ImportPollingUnitsResponse, "/api/geo/polling-units/import", {
        method: "POST",
        body,
      }),
    states: () =>
      call("geo.states", ListStatesResponse, "/api/geo/states", { mock: geo.listStates }),
    lgas: (stateId: string) =>
      call("geo.lgas", ListLgasResponse, "/api/geo/lgas", {
        query: { stateId },
        mock: () => geo.listLgas(stateId),
      }),
    wards: (lgaId: string) =>
      call("geo.wards", ListWardsResponse, "/api/geo/wards", {
        query: { lgaId },
        mock: () => geo.listWards(lgaId),
      }),
    pollingUnits: (wardId: string) =>
      call("geo.pollingUnits", ListPollingUnitsResponse, "/api/geo/polling-units", {
        query: { wardId },
      }),
    /** Places in one ward (polling units and collation centres), for the capture place picker. */
    places: (query: SearchPlacesQuery) =>
      call("geo.places", SearchPlacesResponse, "/api/geo/places", {
        query: { wardId: query.wardId, q: query.q, kind: query.kind },
        mock: () => geo.searchPlaces(query),
      }),
    /** Coordinates go to our own server only, and are never logged there. */
    locate: (lat: number, lng: number) =>
      call("geo.locate", LocateResponse, "/api/geo/locate", { query: { lat, lng } }),
  },

  incidents: {
    list: (query: Partial<z.infer<typeof ListIncidentsQuery>> = {}) =>
      call("incidents.list", ListIncidentsResponse, "/api/incidents", {
        query,
        mock: () => incidents.listIncidents(query),
      }),
    get: (id: string) =>
      call("incidents.get", IncidentDetail, `/api/incidents/${seg(id)}`, {
        mock: () => incidents.getIncident(id),
      }),
    /** @deprecated v0.4: use submitReview. */
    review: (id: string, body: In<typeof ReviewIncidentRequest>) =>
      call("incidents.review", ReviewIncidentResponse, `/api/incidents/${seg(id)}/reviews`, {
        method: "POST",
        body,
      }),
    /** PRD v0.4 review: credible?, type kept or corrected, one outcome. */
    submitReview: (id: string, body: SubmitReviewRequest) =>
      call("incidents.submitReview", SubmitReviewResponse, `/api/incidents/${seg(id)}/reviews`, {
        method: "POST",
        body,
        mock: () => incidents.submitReview(id, body),
      }),
    /** AI-drafted triage brief; slow (several model calls), not stored. */
    brief: (id: string) =>
      call("incidents.brief", IncidentBrief, `/api/incidents/${seg(id)}/brief`, {
        method: "POST",
        mock: () => incidents.briefFor(id),
      }),
  },

  safetyAlerts: {
    /** From the observer's phone when the safety PIN is typed. */
    raise: (body: In<typeof RaiseSafetyAlertRequest>) =>
      call("safetyAlerts.raise", RaiseSafetyAlertResponse, "/api/safety-alerts", {
        method: "POST",
        body,
        mock: () => safety.raise(body.openedAt),
      }),
    list: () =>
      call("safetyAlerts.list", ListSafetyAlertsResponse, "/api/safety-alerts", {
        mock: safety.list,
      }),
    handled: (id: string) =>
      call(
        "safetyAlerts.handled",
        HandleSafetyAlertResponse,
        `/api/safety-alerts/${seg(id)}/handled`,
        { method: "POST", mock: () => safety.handled(id) },
      ),
  },

  public: {
    summary: (stateId?: string) =>
      call("public.summary", PublicSummaryResponse, "/api/public/summary", {
        query: { stateId },
      }),
  },

  // ---- Noah's endpoints: mocked locally until they exist (NEXT_PUBLIC_API_MOCKS=noah) ----

  observers: {
    register: (body: In<typeof RegisterObserverRequest>) =>
      call("observers.register", RegisterObserverResponse, "/api/observers", {
        method: "POST",
        body,
        mock: noah.registerObserver,
      }),
    registerBatch: (body: In<typeof RegisterObserversBatchRequest>) =>
      call("observers.registerBatch", RegisterObserversBatchResponse, "/api/observers/batch", {
        method: "POST",
        body,
        mock: () => noah.registerObserversBatch(body),
      }),
  },

  enrolmentSessions: {
    list: () =>
      call("enrolmentSessions.list", ListEnrolmentSessionsResponse, "/api/enrolment-sessions", {
        mock: noah.listEnrolmentSessions,
      }),
    create: (body: In<typeof CreateEnrolmentSessionRequest>) =>
      call("enrolmentSessions.create", EnrolmentSessionSummary, "/api/enrolment-sessions", {
        method: "POST",
        body,
        mock: () => noah.createEnrolmentSession(body),
      }),
    get: (id: string) =>
      call("enrolmentSessions.get", EnrolmentSessionDetail, `/api/enrolment-sessions/${seg(id)}`, {
        mock: () => noah.getEnrolmentSession(id),
      }),
    close: (id: string) =>
      call(
        "enrolmentSessions.close",
        EnrolmentSessionDetail,
        `/api/enrolment-sessions/${seg(id)}/close`,
        {
          method: "POST",
          mock: () => noah.closeEnrolmentSession(id),
        },
      ),
    join: (body: In<typeof JoinEnrolmentSessionRequest>) =>
      call("enrolmentSessions.join", JoinEnrolmentSessionResponse, "/api/enrolment-sessions/join", {
        method: "POST",
        body,
        mock: () => noah.joinEnrolmentSession(),
      }),
  },

  enrolmentRequests: {
    create: (body: In<typeof CreateEnrolmentRequestRequest>) =>
      call("enrolmentRequests.create", CreateEnrolmentRequestResponse, "/api/enrolment-requests", {
        method: "POST",
        body,
        mock: noah.createEnrolmentRequest,
      }),
    decide: (id: string, approve: boolean) =>
      call(
        "enrolmentRequests.decide",
        EnrolmentRequestView,
        `/api/enrolment-requests/${seg(id)}/decision`,
        { method: "POST", body: { approve }, mock: () => noah.decideEnrolmentRequest(id, approve) },
      ),
    status: (id: string, token: string) =>
      call(
        "enrolmentRequests.status",
        EnrolmentRequestStatusResponse,
        `/api/enrolment-requests/${seg(id)}/status`,
        { method: "POST", body: { token }, mock: () => noah.enrolmentRequestStatus(id) },
      ),
  },

  custodianKeys: {
    /** The three current custodian public keys the officer's browser seals identities to. */
    list: () =>
      call("custodianKeys.list", ListCustodianKeysResponse, "/api/custodian-keys", {
        mock: noah.listCustodianKeys,
      }),
  },

  enrolment: {
    create: (body: In<typeof CreateEnrolmentCodeRequest>) =>
      call("enrolment.create", CreateEnrolmentCodeResponse, "/api/enrolment-codes", {
        method: "POST",
        body,
        mock: () => noah.createEnrolmentCode(body),
      }),
  },

  pseudonyms: {
    redeem: (body: In<typeof RedeemPseudonymRequest>) =>
      call("pseudonyms.redeem", RedeemPseudonymResponse, "/api/pseudonyms/redeem", {
        method: "POST",
        body,
        mock: () => noah.redeemPseudonym(body),
      }),
    issuerKey: (issuerKeyId: string) =>
      call("issuerKeys.get", IssuerKeyResponse, `/api/issuer-keys/${seg(issuerKeyId)}`, {
        mock: () => noah.getIssuerKey(issuerKeyId),
      }),
  },

  uploads: {
    create: (body: In<typeof CreateUploadRequest>) =>
      call("uploads.create", CreateUploadResponse, "/api/uploads", {
        method: "POST",
        body,
        mock: noah.createUpload,
      }),
  },

  reports: {
    submit: (body: In<typeof SubmitReportRequest>) =>
      call("reports.submit", SubmitReportResponse, "/api/reports", {
        method: "POST",
        body,
        mock: () => noah.submitReport(body),
      }),
  },

  evidence: {
    create: (incidentId: string) =>
      call(
        "evidence.create",
        CreateEvidencePackResponse,
        `/api/incidents/${seg(incidentId)}/evidence-packs`,
        { method: "POST", mock: () => noah.createEvidencePack(incidentId) },
      ),
    get: (packId: string) =>
      call("evidence.get", EvidencePack, `/api/evidence-packs/${seg(packId)}`, {
        mock: () => noah.getEvidencePack(packId),
      }),
    sign: (packId: string, body: In<typeof SignCertificateRequest>) =>
      // 204 No Content: read the pack again to see the signature.
      call("evidence.sign", z.undefined(), `/api/evidence-packs/${seg(packId)}/certificate`, {
        method: "POST",
        body,
        mock: () => {
          noah.signCertificate(packId, body.officerName);
          return undefined;
        },
      }),
  },
};
