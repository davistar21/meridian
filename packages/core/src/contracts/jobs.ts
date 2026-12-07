import { z } from "zod";
import { CaptureType, IncidentType } from "../enums";
import { Id, IsoDateTime, Sha256Hex } from "../primitives";
import { ClassifierResult, LivenessResult } from "./incidents";

/**
 * Payload for the Python worker's `verify_media` job. Deliberately has no
 * location, pseudonym, note or device identity: the worker only needs the
 * bytes and the hashes the device signed.
 */
const VerifyMediaChunk = z
  .object({
    index: z.number().int().nonnegative(),
    byteLength: z.number().int().positive(),
    mediaSha256: Sha256Hex,
  })
  .strict();

export const VerifyMediaJob = z
  .object({
    media: z
      .object({
        blobKey: z.string().min(1).max(1024),
        sha256: Sha256Hex,
        byteLength: z.number().int().positive(),
      })
      .strict(),
    chunks: z.array(VerifyMediaChunk).min(1),
    sensorLogBlobKey: z.string().min(1).max(1024).optional(),
    sensorLogSha256: Sha256Hex.optional(),
    sensorLogByteLength: z.number().int().positive().optional(),
  })
  // Strict on purpose: an accidental location, pseudonym or note field must
  // fail at enqueue time, not sit in the jobs table.
  .strict()
  .superRefine((job, ctx) => {
    const sensorFields = [job.sensorLogBlobKey, job.sensorLogSha256, job.sensorLogByteLength];
    const present = sensorFields.filter((value) => value !== undefined).length;
    if (present !== 0 && present !== 3) {
      ctx.addIssue({
        code: "custom",
        message: "sensor log fields must be provided together",
        path: ["sensorLogBlobKey"],
      });
    }

    const chunkTotal = job.chunks.reduce((sum, chunk) => sum + chunk.byteLength, 0);
    if (chunkTotal !== job.media.byteLength) {
      ctx.addIssue({
        code: "custom",
        message: "chunk byteLengths must add up to media.byteLength",
        path: ["chunks"],
      });
    }

    for (const [position, chunk] of job.chunks.entries()) {
      if (chunk.index !== position) {
        ctx.addIssue({
          code: "custom",
          message: "chunks must be ordered by index starting at 0",
          path: ["chunks", position, "index"],
        });
      }
    }
  });
export type VerifyMediaJob = z.infer<typeof VerifyMediaJob>;

export const BlobDigest = z.object({
  sha256: Sha256Hex,
  byteLength: z.number().int().nonnegative(),
});
export type BlobDigest = z.infer<typeof BlobDigest>;

/**
 * Worker result stored on the job. `ok: false` is permanent (the queue marks
 * the job done); Noah's ingest turns it into a rejection reason. Transient
 * storage failures never produce a result: the job is retried with backoff.
 */
export const VerifyMediaResult = z.object({
  ok: z.boolean(),
  reason: z.string().nullable(),
  media: BlobDigest.nullable(),
  sensorLog: BlobDigest.nullable(),
  chunksVerified: z.number().int().nonnegative(),
});
export type VerifyMediaResult = z.infer<typeof VerifyMediaResult>;

/**
 * Liveness context computed by ingest. It carries the distance the report
 * landed from its ward centroid, never the exact GPS point, and the capture
 * timestamps needed to detect window and clock-manipulation problems.
 */
const ReportContext = z
  .object({
    distanceToWardM: z.number().nonnegative().nullable(),
    capturedAt: IsoDateTime,
    electionWindow: z
      .object({
        start: IsoDateTime,
        end: IsoDateTime,
      })
      .strict()
      .refine((window) => new Date(window.end).getTime() >= new Date(window.start).getTime(), {
        message: "electionWindow.end must not precede start",
        path: ["end"],
      }),
    clockJumpMs: z.number().nonnegative(),
  })
  .strict();

/**
 * Payload for `analyse_report`.
 *
 * The classifier sees the note, transcript and optional keyframes, but never
 * the report's exact location or pseudonym. `note` and `transcript` are report
 * content: log lengths or verdicts, never either string.
 */
export const AnalyseReportJob = z
  .object({
    reportId: Id,
    captureType: CaptureType,
    media: z
      .object({
        blobKey: z.string().min(1).max(1024),
        mimeType: z.string().min(1).max(255),
      })
      .strict(),
    voiceNote: z
      .object({
        blobKey: z.string().min(1).max(1024),
        mimeType: z.string().min(1).max(255),
      })
      .strict()
      .optional(),
    sensorLogBlobKey: z.string().min(1).max(1024).optional(),
    keyframeBlobKeys: z.array(z.string().min(1).max(1024)).max(8).optional(),
    note: z.string().max(4000).optional(),
    transcript: z.string().max(20_000).optional(),
    observerType: IncidentType.nullable(),
    context: ReportContext,
  })
  .strict();
export type AnalyseReportJob = z.infer<typeof AnalyseReportJob>;

/**
 * Result stored on the job. Transcript text is deliberately absent: it can
 * contain names or other personal data, so only the classifier verdict and a
 * boolean are persisted here.
 */
export const AnalyseReportResult = z
  .object({
    liveness: LivenessResult,
    classifier: ClassifierResult,
    transcribed: z.boolean(),
    writtenBack: z.boolean(),
  })
  .strict();
export type AnalyseReportResult = z.infer<typeof AnalyseReportResult>;
