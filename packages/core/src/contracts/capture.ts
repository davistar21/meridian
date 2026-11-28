import { z } from "zod";
import { CaptureType, IncidentType, ReportStatus } from "../enums";
import { Base64Url, EcP256PublicJwk, Id, IsoDateTime, LatLng, Sha256Hex } from "../primitives";
import { PseudonymCredential } from "./accreditation";

/**
 * One 2-second video chunk (or the single photo).
 * chainHash_i = SHA256(chainHash_{i-1} || mediaSha256_i || sensorDigest_i), starting from 32 zero bytes.
 */
export const ChunkEntry = z.object({
  index: z.number().int().min(0),
  byteLength: z.number().int().positive(),
  mediaSha256: Sha256Hex,
  sensorDigest: Sha256Hex,
  chainHash: Sha256Hex,
});

/** Everything the device signs. Canonicalised with RFC 8785 (JCS) before signing. */
export const CaptureManifest = z.object({
  version: z.literal(1),
  captureType: CaptureType,
  mimeType: z.string(),
  startedAt: IsoDateTime, // device wall clock
  endedAt: IsoDateTime,
  monotonicDurationMs: z.number().nonnegative(), // performance.now() delta; detects clock jumps
  location: LatLng.extend({
    accuracyM: z.number().nonnegative(),
    capturedAt: IsoDateTime,
  }).nullable(),
  chunks: z.array(ChunkEntry).min(1),
  chainHead: Sha256Hex, // == chunks[last].chainHash
  media: z.object({ sha256: Sha256Hex, byteLength: z.number().int().positive() }),
  sensorLog: z.object({ sha256: Sha256Hex, byteLength: z.number().int().positive() }),
  devicePublicKey: EcP256PublicJwk,
});
export type CaptureManifest = z.infer<typeof CaptureManifest>;

export const SignedManifest = z.object({
  manifest: CaptureManifest,
  /** ECDSA P-256 / SHA-256 over JCS(manifest), IEEE P1363 encoding (WebCrypto's default). */
  signature: Base64Url,
});
export type SignedManifest = z.infer<typeof SignedManifest>;

/**
 * POST /api/uploads   (no session; pseudonym required)
 * Returns a short-lived URL the phone PUTs the file to directly. Media never passes through Next.js.
 */
export const CreateUploadRequest = z.object({
  credential: PseudonymCredential,
  kind: z.enum(["media", "sensor_log", "voice_note"]),
  sha256: Sha256Hex,
  byteLength: z.number().int().positive(),
  mimeType: z.string(),
});
export const CreateUploadResponse = z.object({
  blobKey: z.string(),
  uploadUrl: z.url(),
  expiresAt: IsoDateTime,
  /** Headers the PUT must send (e.g. x-ms-blob-type for Azure). */
  headers: z.record(z.string(), z.string()),
});

/** POST /api/reports   (no session; pseudonym required) */
export const SubmitReportRequest = z.object({
  credential: PseudonymCredential,
  signedManifest: SignedManifest,
  mediaBlobKey: z.string(),
  sensorLogBlobKey: z.string(),
  observerType: IncidentType.optional(),
  note: z
    .object({ text: z.string().max(2000).optional(), voiceNoteBlobKey: z.string().optional() })
    .optional(),
  /** Set when the report is sent while the duress PIN is active. */
  duress: z.boolean().default(false),
});
export const SubmitReportResponse = z.object({
  reportId: Id,
  status: ReportStatus,
  rejectionReason: z.string().nullable(),
});
