import { describe, expect, it } from "vitest";
import {
  CaptureManifest,
  CreateUserRequest,
  CreateUserResponse,
  ErrorEnvelope,
  HTTP_STATUS,
  ErrorCode,
  LocationView,
  LoginRequest,
  PRECISE_LOCATION_ROLES,
  AnalyseReportJob,
  AnalyseReportResult,
  ReviewIncidentRequest,
  VerifyMediaJob,
  VerifyMediaResult,
} from "./index";

const hex = (c: string) => c.repeat(64);

const manifest = {
  version: 1,
  captureType: "video",
  mimeType: "video/webm",
  startedAt: "2027-01-16T10:00:00+01:00",
  endedAt: "2027-01-16T10:00:04+01:00",
  monotonicDurationMs: 4012,
  location: { lat: 6.5244, lng: 3.3792, accuracyM: 12, capturedAt: "2027-01-16T10:00:00+01:00" },
  chunks: [
    {
      index: 0,
      byteLength: 1000,
      mediaSha256: hex("a"),
      sensorDigest: hex("b"),
      chainHash: hex("c"),
    },
  ],
  chainHead: hex("c"),
  media: { sha256: hex("d"), byteLength: 1000 },
  sensorLog: { sha256: hex("e"), byteLength: 200 },
  devicePublicKey: { kty: "EC", crv: "P-256", x: "abc_-", y: "def_-" },
};

describe("CaptureManifest", () => {
  it("accepts a well-formed manifest", () => {
    expect(CaptureManifest.safeParse(manifest).success).toBe(true);
  });

  it("rejects uppercase hex digests", () => {
    const bad = { ...manifest, chainHead: "C".repeat(64) };
    expect(CaptureManifest.safeParse(bad).success).toBe(false);
  });

  it("rejects a manifest with no chunks", () => {
    expect(CaptureManifest.safeParse({ ...manifest, chunks: [] }).success).toBe(false);
  });
});

describe("LocationView", () => {
  it("never carries a precise point at ward precision", () => {
    const parsed = LocationView.parse({
      precision: "ward",
      wardId: "0b6f0a3e-6f43-4c6e-9d2e-1b9f3c2a7d11",
      centroid: { lat: 6.5, lng: 3.4 },
      point: { lat: 6.5244, lng: 3.3792 },
    });
    expect("point" in parsed).toBe(false);
  });
});

describe("roles", () => {
  it("limits precise location to vetted analysts and legal", () => {
    expect([...PRECISE_LOCATION_ROLES].sort()).toEqual(["legal", "vetted_analyst"]);
  });
});

describe("errors", () => {
  it("maps every error code to an HTTP status", () => {
    for (const code of ErrorCode.options) expect(HTTP_STATUS[code]).toBeGreaterThanOrEqual(400);
  });

  it("validates the envelope", () => {
    const ok = ErrorEnvelope.safeParse({
      error: { code: "not_found", message: "Ward not found", requestId: "r1" },
    });
    expect(ok.success).toBe(true);
  });
});

describe("ReviewIncidentRequest", () => {
  it("accepts a correction with a type", () => {
    expect(
      ReviewIncidentRequest.safeParse({ action: "correct", type: "vote_buying" }).success,
    ).toBe(true);
  });

  it("rejects a correction without a type", () => {
    expect(ReviewIncidentRequest.safeParse({ action: "correct" }).success).toBe(false);
  });

  it("accepts a confirm without a type", () => {
    expect(ReviewIncidentRequest.safeParse({ action: "confirm" }).success).toBe(true);
  });
});

describe("LoginRequest", () => {
  const base = { email: "analyst@demo.meridian", password: "demo-password" };

  it("normalizes the email", () => {
    const parsed = LoginRequest.parse({
      ...base,
      email: "  ANALYST@DEMO.MERIDIAN ",
    });
    expect(parsed.email).toBe("analyst@demo.meridian");
  });

  it("accepts a six-digit TOTP", () => {
    expect(LoginRequest.safeParse({ ...base, totp: "123456" }).success).toBe(true);
  });

  it("rejects a malformed TOTP", () => {
    expect(LoginRequest.safeParse({ ...base, totp: "12345" }).success).toBe(false);
    expect(LoginRequest.safeParse({ ...base, totp: "abcdef" }).success).toBe(false);
  });

  it("rejects a short password", () => {
    expect(LoginRequest.safeParse({ ...base, password: "short" }).success).toBe(false);
  });
});

describe("CreateUserRequest", () => {
  it("normalizes the display name and email", () => {
    const parsed = CreateUserRequest.parse({
      displayName: "  New Person ",
      email: " NEW@Example.COM ",
      role: "volunteer",
    });
    expect(parsed).toEqual({
      displayName: "New Person",
      email: "new@example.com",
      role: "volunteer",
    });
  });

  it("rejects an unknown role", () => {
    expect(
      CreateUserRequest.safeParse({
        displayName: "New Person",
        email: "new@example.com",
        role: "observer",
      }).success,
    ).toBe(false);
  });
});

describe("CreateUserResponse", () => {
  const user = {
    id: "00000000-0000-4000-8000-000000000099",
    displayName: "New Person",
    email: "new@example.com",
    role: "volunteer",
    createdAt: "2026-12-01T08:00:00Z",
    disabledAt: null,
  };

  it("requires one-time credentials", () => {
    expect(CreateUserResponse.safeParse({ user }).success).toBe(false);
    expect(
      CreateUserResponse.safeParse({
        user,
        credentials: {
          password: "long-enough-password",
          totpSecret: "JBSWY3DPEHPK3PXP",
          otpauthUrl: "otpauth://totp/Meridian:new@example.com?secret=JBSWY3DPEHPK3PXP",
        },
      }).success,
    ).toBe(true);
  });
});

describe("VerifyMediaJob", () => {
  const job = {
    media: { blobKey: "evidence/m1", sha256: hex("a"), byteLength: 10 },
    chunks: [
      { index: 0, byteLength: 4, mediaSha256: hex("b") },
      { index: 1, byteLength: 6, mediaSha256: hex("c") },
    ],
  };

  it("accepts a media-only payload", () => {
    expect(VerifyMediaJob.safeParse(job).success).toBe(true);
  });

  it("accepts a complete sensor log", () => {
    expect(
      VerifyMediaJob.safeParse({
        ...job,
        sensorLogBlobKey: "evidence/s1",
        sensorLogSha256: hex("d"),
        sensorLogByteLength: 20,
      }).success,
    ).toBe(true);
  });

  it("rejects a partial sensor log", () => {
    expect(VerifyMediaJob.safeParse({ ...job, sensorLogSha256: hex("d") }).success).toBe(false);
  });

  it("rejects chunks that do not add up to the media size", () => {
    expect(
      VerifyMediaJob.safeParse({
        ...job,
        chunks: [{ index: 0, byteLength: 9, mediaSha256: hex("b") }],
      }).success,
    ).toBe(false);
  });

  it("rejects out-of-order chunks", () => {
    expect(
      VerifyMediaJob.safeParse({
        ...job,
        chunks: [
          { index: 1, byteLength: 4, mediaSha256: hex("b") },
          { index: 0, byteLength: 6, mediaSha256: hex("c") },
        ],
      }).success,
    ).toBe(false);
  });

  it("rejects identifying fields at enqueue time", () => {
    expect(VerifyMediaJob.safeParse({ ...job, location: { lat: 6.5, lng: 3.3 } }).success).toBe(
      false,
    );
  });
});

describe("VerifyMediaResult", () => {
  it("parses a success result", () => {
    const result = {
      ok: true,
      reason: null,
      media: { sha256: hex("a"), byteLength: 10 },
      sensorLog: null,
      chunksVerified: 2,
    };
    expect(VerifyMediaResult.parse(result)).toEqual(result);
  });

  it("parses a permanent failure result", () => {
    const parsed = VerifyMediaResult.parse({
      ok: false,
      reason: "media sha256 mismatch",
      media: { sha256: hex("b"), byteLength: 10 },
      sensorLog: null,
      chunksVerified: 0,
    });
    expect(parsed.ok).toBe(false);
    expect(parsed.reason).toContain("mismatch");
  });
});

describe("AnalyseReportJob", () => {
  const job = {
    reportId: "00000000-0000-4000-8000-000000000001",
    captureType: "photo",
    media: { blobKey: "evidence/r1", mimeType: "image/jpeg" },
    observerType: "vote_buying",
    context: {
      distanceToWardM: 120,
      capturedAt: "2027-01-16T10:00:00+00:00",
      electionWindow: {
        start: "2027-01-16T07:00:00+00:00",
        end: "2027-01-16T18:00:00+00:00",
      },
      clockJumpMs: 100,
    },
  } as const;

  it("accepts a job without content or keyframes", () => {
    expect(AnalyseReportJob.safeParse(job).success).toBe(true);
  });

  it("accepts note, transcript, voice note and keyframe keys", () => {
    expect(
      AnalyseReportJob.safeParse({
        ...job,
        note: "They bribed voters.",
        transcript: "A voice describes cash changing hands.",
        voiceNote: { blobKey: "evidence/v1", mimeType: "audio/webm" },
        keyframeBlobKeys: ["evidence/k1"],
      }).success,
    ).toBe(true);
  });

  it("rejects exact location and pseudonym fields", () => {
    expect(AnalyseReportJob.safeParse({ ...job, location: { lat: 6.5, lng: 3.3 } }).success).toBe(
      false,
    );
    expect(AnalyseReportJob.safeParse({ ...job, pseudonymHash: hex("a") }).success).toBe(false);
  });

  it("rejects exact GPS inside the context block", () => {
    expect(
      AnalyseReportJob.safeParse({
        ...job,
        context: { ...job.context, lat: 6.5, lng: 3.3 },
      }).success,
    ).toBe(false);
  });

  it("rejects a negative distance and an unknown observer type", () => {
    expect(
      AnalyseReportJob.safeParse({
        ...job,
        context: { ...job.context, distanceToWardM: -1 },
      }).success,
    ).toBe(false);
    expect(AnalyseReportJob.safeParse({ ...job, observerType: "invented" }).success).toBe(false);
  });

  it("rejects an election window that ends before it starts", () => {
    expect(
      AnalyseReportJob.safeParse({
        ...job,
        context: {
          ...job.context,
          electionWindow: {
            start: "2027-01-16T18:00:00+00:00",
            end: "2027-01-16T07:00:00+00:00",
          },
        },
      }).success,
    ).toBe(false);
  });
});

describe("AnalyseReportResult", () => {
  it("parses the worker result without transcript text", () => {
    const result = {
      liveness: {
        verdict: "pass",
        signals: [
          {
            name: "context",
            verdict: "pass",
            score: 1,
            detail: "Capture is inside the ward and election window.",
          },
        ],
      },
      classifier: {
        provider: "mock",
        type: "vote_buying",
        confidence: 0.6,
        reason: "Mock classifier used the observer category.",
      },
      transcribed: true,
      writtenBack: true,
    };
    expect(AnalyseReportResult.parse(result)).toEqual(result);
  });

  it("rejects transcript text in the result", () => {
    expect(
      AnalyseReportResult.safeParse({
        liveness: { verdict: "inconclusive", signals: [] },
        classifier: {
          provider: "mock",
          type: "other",
          confidence: 0.2,
          reason: "No signal.",
        },
        transcribed: true,
        writtenBack: true,
        transcript: "sensitive text",
      }).success,
    ).toBe(false);
  });
});
