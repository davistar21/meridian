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
