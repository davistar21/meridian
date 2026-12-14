import {
  b64urlDecode,
  b64urlEncode,
  blindSign,
  generateCustodianKey,
  generateIssuerKey,
  type IssuerKeyPair,
} from "@meridian/core";
import type {
  CreateEnrolmentCodeRequest,
  EvidencePack,
  RedeemPseudonymRequest,
  SubmitReportRequest,
} from "@meridian/core";
import type { z } from "zod";

/**
 * Local stand-ins for Noah's endpoints until they exist. Every value here is
 * synthetic and is validated by the same contract as the real response.
 * Remove each one the day its endpoint is real.
 */

type Req<T extends z.ZodType> = z.input<T>;

const DEMO_WARD_ID = "00000000-0000-4000-8000-0000000000a3";
const DEMO_ISSUER_KEY = "ik-demo-ward3-2027-01-16";

const inMinutes = (m: number) => new Date(Date.now() + m * 60_000).toISOString();

export function registerObserver() {
  return { escrowId: crypto.randomUUID() };
}

/** Three throwaway custodian keys per page load, so sealing runs for real. */
let custodians: Promise<
  { custodian: "A" | "B" | "C"; custodianKeyId: string; publicKeySpki: string }[]
> | null = null;
export function listCustodianKeys() {
  custodians ??= Promise.all(
    (["A", "B", "C"] as const).map(async (custodian) => ({
      custodian,
      custodianKeyId: `ck_mock_${custodian}`,
      publicKeySpki: b64urlEncode((await generateCustodianKey()).publicKeySpki),
    })),
  );
  return custodians.then((items) => ({ items }));
}

export function createEnrolmentCode(_req: Req<typeof CreateEnrolmentCodeRequest>) {
  return { code: "K7Q4-MXD2-9ABC", expiresAt: inMinutes(15), issuerKeyId: DEMO_ISSUER_KEY };
}

/**
 * The mock issuer signs for real (RFC 9474 blind RSA), so the phone's
 * finalize and verify steps run exactly as they will against the server.
 * One key per page load; generated on first use (2048-bit RSA takes a moment).
 */
let issuer: Promise<IssuerKeyPair> | null = null;
const mockIssuer = () => (issuer ??= generateIssuerKey());

export async function redeemPseudonym(req: Req<typeof RedeemPseudonymRequest>) {
  const key = await mockIssuer();
  const blindSignature = await blindSign(key.privateKeyPkcs8, b64urlDecode(req.blindedMessage));
  return {
    blindSignature: b64urlEncode(blindSignature),
    issuerKeyId: DEMO_ISSUER_KEY,
    wardId: DEMO_WARD_ID,
    electionDate: "2027-01-16",
  };
}

export async function getIssuerKey(issuerKeyId: string) {
  const key = await mockIssuer();
  return {
    issuerKeyId,
    wardId: DEMO_WARD_ID,
    electionDate: "2027-01-16",
    publicKeySpki: b64urlEncode(key.publicKeySpki),
  };
}

export function createUpload() {
  const id = crypto.randomUUID();
  return {
    blobKey: `mock/${id}`,
    // Never fetched: the outbox skips the PUT when the upload target is mocked.
    uploadUrl: `https://mock.invalid/upload/${id}`,
    expiresAt: inMinutes(10),
    headers: { "x-ms-blob-type": "BlockBlob" },
  };
}

export function submitReport(_req: Req<typeof SubmitReportRequest>) {
  return { reportId: crypto.randomUUID(), status: "received", rejectionReason: null };
}

/** Packs move from "building" to "ready" after a few seconds, like the real job will. */
const packs = new Map<string, { incidentId: string; createdAt: number; signedBy: string | null }>();

export function createEvidencePack(incidentId: string) {
  const packId = crypto.randomUUID();
  packs.set(packId, { incidentId, createdAt: Date.now(), signedBy: null });
  return { packId };
}

export function getEvidencePack(packId: string): z.input<typeof EvidencePack> {
  const pack = packs.get(packId) ?? {
    incidentId: crypto.randomUUID(),
    createdAt: Date.now() - 60_000,
    signedBy: null,
  };
  const ready = Date.now() - pack.createdAt > 4_000;
  return {
    id: packId,
    incidentId: pack.incidentId,
    status: ready ? "ready" : "building",
    createdAt: new Date(pack.createdAt).toISOString(),
    sha256: ready ? "c1d07e94a3b2" + "0".repeat(44) + "0f6e58aa" : null,
    downloadUrl: null,
    certificate: {
      status: pack.signedBy ? "signed" : "draft",
      signedByName: pack.signedBy,
      signedAt: pack.signedBy ? new Date().toISOString() : null,
    },
  };
}

export function signCertificate(packId: string, officerName: string) {
  const pack = packs.get(packId);
  if (pack) pack.signedBy = officerName;
  return getEvidencePack(packId);
}

// ---------------------------------------------------------------------------
// Group enrolment (ADR-004). One in-memory session per page load: the
// officer's and the observer's mocks can't see each other, so a request
// appears in the queue on its own a few seconds after the session opens.
// ---------------------------------------------------------------------------

export function registerObserversBatch(req: { escrows: unknown[] }) {
  return { escrowIds: req.escrows.map(() => crypto.randomUUID()) };
}

interface MockRequest {
  id: string;
  matchCode: string;
  status: "pending" | "approved" | "rejected" | "delivered";
  createdAt: string;
  decidedAt: string | null;
}
interface MockSession {
  id: string;
  handle: string;
  wardId: string;
  electionDate: string;
  cap: number;
  opensAt: string;
  closesAt: string;
  closedAt: string | null;
  requests: MockRequest[];
}
const sessions = new Map<string, MockSession>();

function summary(s: MockSession) {
  const pending = s.requests.filter((r) => r.status === "pending").length;
  const enrolled = s.requests.filter(
    (r) => r.status === "approved" || r.status === "delivered",
  ).length;
  const { requests: _requests, ...rest } = s;
  return { ...rest, wardName: "Demo Ward 3", used: pending + enrolled, pending, enrolled };
}

export function listEnrolmentSessions() {
  return { items: [...sessions.values()].reverse().map(summary) };
}

export function createEnrolmentSession(req: {
  wardId: string;
  electionDate: string;
  cap: number;
  minutes: number;
}) {
  const s: MockSession = {
    id: crypto.randomUUID(),
    handle: "MKS3Q7RD",
    wardId: req.wardId,
    electionDate: req.electionDate,
    cap: req.cap,
    opensAt: new Date().toISOString(),
    closesAt: inMinutes(req.minutes),
    closedAt: null,
    requests: [],
  };
  sessions.set(s.id, s);
  return summary(s);
}

export function getEnrolmentSession(id: string) {
  const s = sessions.get(id);
  if (!s) throw new Error("No such mock session");
  if (s.requests.length === 0 && Date.now() - Date.parse(s.opensAt) > 3000) {
    s.requests.push({
      id: crypto.randomUUID(),
      matchCode: "4821",
      status: "pending",
      createdAt: new Date().toISOString(),
      decidedAt: null,
    });
  }
  const open = !s.closedAt && Date.now() < Date.parse(s.closesAt);
  const secondsLeft = 60 - new Date().getSeconds();
  return {
    ...summary(s),
    code: open ? (Math.floor(Date.now() / 60_000) % 2 ? "7KD-Q2M" : "R4X-9TB") : null,
    secondsLeft,
    requests: [...s.requests].reverse(),
  };
}

export function closeEnrolmentSession(id: string) {
  const s = sessions.get(id);
  if (s) s.closedAt = new Date().toISOString();
  return getEnrolmentSession(id);
}

export function decideEnrolmentRequest(id: string, approve: boolean) {
  for (const s of sessions.values()) {
    const r = s.requests.find((x) => x.id === id);
    if (r) {
      r.status = approve ? "approved" : "rejected";
      r.decidedAt = new Date().toISOString();
      return r;
    }
  }
  throw new Error("No such mock request");
}

export async function joinEnrolmentSession() {
  return {
    joinPass: "mock-join-pass",
    wardName: "Demo Ward 3",
    electionDate: "2027-01-16",
    custodianKeys: (await listCustodianKeys()).items,
  };
}

let polls = 0;
export function createEnrolmentRequest() {
  polls = 0;
  return { requestId: crypto.randomUUID(), matchCode: "4821", token: "mock-token" };
}

/** Pending for two polls, then approved with a code for the demo ward. */
export function enrolmentRequestStatus(_id: string) {
  polls += 1;
  if (polls <= 2) return { status: "pending" as const, ticket: null };
  return {
    status: "delivered" as const,
    ticket: { code: "K7Q4-MXD2-9ABC", issuerKeyId: DEMO_ISSUER_KEY },
  };
}
