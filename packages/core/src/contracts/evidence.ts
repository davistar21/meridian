import { z } from "zod";
import { Id, IsoDateTime, Sha256Hex } from "../primitives";

/** POST /api/incidents/:id/evidence-packs   (role: legal) - built asynchronously by a job. */
export const CreateEvidencePackResponse = z.object({ packId: Id });

/** GET /api/evidence-packs/:id   (role: legal) */
export const EvidencePack = z.object({
  id: Id,
  incidentId: Id,
  status: z.enum(["building", "ready", "failed"]),
  createdAt: IsoDateTime,
  /** Hash of the zip; also written to the append-only custody log. */
  sha256: Sha256Hex.nullable(),
  downloadUrl: z.url().nullable(),
  certificate: z.object({
    status: z.enum(["draft", "signed"]),
    signedByName: z.string().nullable(), // the CSO's responsible officer, entered at signing
    signedAt: IsoDateTime.nullable(),
  }),
});

/** POST /api/evidence-packs/:id/certificate   (role: legal) - the officer attests and signs the draft. */
export const SignCertificateRequest = z.object({
  officerName: z.string().min(2),
  officerPosition: z.string().min(2),
  attestation: z.literal(true),
});
