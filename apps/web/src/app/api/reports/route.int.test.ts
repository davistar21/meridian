import {
  AnalyseReportJob,
  VerifyMediaJob,
  b64urlDecode,
  b64urlEncode,
  sha256Hex,
  signManifest,
} from "@meridian/core";
import { eq, inArray } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { incidentReports, jobs, reportRejections, reports, uploads } from "@/server/db/schema";
import { MAX_REPORTS_PER_PSEUDONYM } from "@/server/ingest/service";
import { signedCapture } from "../../../../test/capture";
import { testDb } from "../../../../test/helpers";
import { prepareReport, sendReport, twoPlaces, uploadFile } from "../../../../test/ingest";
import { electionDateCoveringNow, issueCredential } from "../../../../test/trust";

async function expectRejected(body: unknown, reason: string) {
  const res = await sendReport(body);
  expect(res.status).toBe(200);
  expect(res.json).toMatchObject({ status: "rejected", rejectionReason: reason });
  return res.json;
}

describe("POST /api/reports: accepted", () => {
  it("stores the report, joins an incident and queues both worker jobs", async () => {
    const { body, credential } = await prepareReport();
    const res = await sendReport(body);
    expect(res.status).toBe(200);
    expect(res.json).toMatchObject({ status: "verified", rejectionReason: null });
    const reportId = res.json.reportId as string;

    const [report] = await testDb().select().from(reports).where(eq(reports.id, reportId));
    expect(report).toMatchObject({
      status: "verified",
      pseudonym: credential.pseudonym,
      duress: false,
    });

    const used = await testDb()
      .select()
      .from(uploads)
      .where(inArray(uploads.blobKey, [body.mediaBlobKey, body.sensorLogBlobKey]));
    expect(used.every((u) => u.usedByReportId === reportId)).toBe(true);

    const [membership] = await testDb()
      .select()
      .from(incidentReports)
      .where(eq(incidentReports.reportId, reportId));
    expect(membership).toMatchObject({
      status: "verified",
      deviceThumbprint: report!.deviceThumbprint,
    });

    const queued = await testDb()
      .select()
      .from(jobs)
      .where(inArray(jobs.id, [report!.verifyMediaJobId!, report!.analyseReportJobId!]));
    const verify = queued.find((j) => j.type === "verify_media");
    const analyse = queued.find((j) => j.type === "analyse_report");
    VerifyMediaJob.parse(verify?.payload);
    expect(AnalyseReportJob.parse(analyse?.payload)).toMatchObject({ reportId });
    // The worker never sees the code name, its signature or the exact GPS point.
    for (const job of queued) {
      const text = JSON.stringify(job.payload);
      expect(text).not.toContain(credential.pseudonym);
      expect(text).not.toContain(credential.signature);
      expect(text).not.toContain("6.5244");
    }
  });

  it("returns the first result when the same report is sent twice", async () => {
    const { body } = await prepareReport();
    const first = await sendReport(body);
    const second = await sendReport(body);
    expect(second.json).toEqual(first.json);
    const rows = await testDb()
      .select()
      .from(reports)
      .where(eq(reports.mediaBlobKey, body.mediaBlobKey));
    expect(rows).toHaveLength(1);
  });
});

describe("POST /api/reports: refused (normal answer, small record kept)", () => {
  it("forged code name", async () => {
    const { body } = await prepareReport();
    const sig = b64urlDecode(body.credential.signature);
    sig[9] = (sig[9] ?? 0) ^ 1;
    const json = await expectRejected(
      { ...body, credential: { ...body.credential, signature: b64urlEncode(sig) } },
      "invalid_pseudonym",
    );
    const [record] = await testDb()
      .select()
      .from(reportRejections)
      .where(eq(reportRejections.id, json.reportId as string));
    expect(record).toMatchObject({ reason: "invalid_pseudonym" });
    expect(Object.keys(record!).sort()).toEqual([
      "createdAt",
      "detail",
      "id",
      "pseudonymHash",
      "reason",
    ]);
  });

  it("flipped phone signature", async () => {
    const { body } = await prepareReport();
    const sig = b64urlDecode(body.signedManifest.signature);
    sig[0] = (sig[0] ?? 0) ^ 1;
    await expectRejected(
      { ...body, signedManifest: { ...body.signedManifest, signature: b64urlEncode(sig) } },
      "invalid_device_signature",
    );
  });

  it("broken video chain names the piece", async () => {
    const { body, capture } = await prepareReport();
    const chunks = capture.signed.manifest.chunks.map((c) =>
      c.index === 2 ? { ...c, mediaSha256: "0".repeat(64) } : c,
    );
    const resigned = await signManifest(capture.keys.privateKey, {
      ...capture.signed.manifest,
      chunks,
    });
    const json = await expectRejected({ ...body, signedManifest: resigned }, "chain_broken");
    const [record] = await testDb()
      .select()
      .from(reportRejections)
      .where(eq(reportRejections.id, json.reportId as string));
    expect(record?.detail).toBe("chunk 2");
  });

  it("filmed before the election window", async () => {
    const [place] = await twoPlaces();
    const credential = await issueCredential(place.wardId, electionDateCoveringNow());
    const early = await signedCapture({
      placeId: place.id,
      startedAt: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString(),
    });
    const { body } = await prepareReport({ credential });
    await expectRejected({ ...body, signedManifest: early.signed }, "captured_outside_window");
  });

  it("place in another ward, or an unknown place", async () => {
    const [, otherWardPlace] = await twoPlaces();
    const outside = await prepareReport({ placeId: otherWardPlace.id });
    await expectRejected(outside.body, "place_outside_ward");
    const unknown = await prepareReport({ placeId: crypto.randomUUID() });
    await expectRejected(unknown.body, "unknown_place");
  });

  it("file never uploaded, wrong size stored, or someone else's locker", async () => {
    const [place] = await twoPlaces();
    const credential = await issueCredential(place.wardId, electionDateCoveringNow());
    const ready = await prepareReport({ credential });
    const { manifest } = ready.capture.signed;
    const { media } = ready.capture.recording;

    const notUploaded = await uploadFile(credential, "media", media, manifest.media, {
      put: false,
    });
    await expectRejected({ ...ready.body, mediaBlobKey: notUploaded }, "media_missing");

    const truncated = await uploadFile(credential, "media", media, manifest.media, {
      put: media.subarray(0, media.length - 1),
    });
    await expectRejected({ ...ready.body, mediaBlobKey: truncated }, "media_mismatch");

    const stranger = await issueCredential(place.wardId, electionDateCoveringNow());
    const theirs = await uploadFile(stranger, "media", media, manifest.media);
    await expectRejected({ ...ready.body, mediaBlobKey: theirs }, "media_missing");

    const wrongHash = await uploadFile(credential, "media", media, {
      sha256: await sha256Hex(new Uint8Array([1])),
      byteLength: media.length,
    });
    await expectRejected({ ...ready.body, mediaBlobKey: wrongHash }, "media_mismatch");
  });

  it("a file can't be reused by a second report", async () => {
    const [place] = await twoPlaces();
    const credential = await issueCredential(place.wardId, electionDateCoveringNow());
    const first = await prepareReport({ credential });
    expect((await sendReport(first.body)).json.status).toBe("verified");
    const second = await prepareReport({ credential });
    await expectRejected(
      { ...second.body, mediaBlobKey: first.body.mediaBlobKey },
      "media_missing",
    );
  });

  it(`stops at ${MAX_REPORTS_PER_PSEUDONYM} reports per code name`, async () => {
    const ready = await prepareReport();
    const [template] = await testDb().select().from(reports).limit(1);
    const hash = await sha256Hex(b64urlDecode(ready.credential.pseudonym));
    await testDb()
      .insert(reports)
      .values(
        Array.from({ length: MAX_REPORTS_PER_PSEUDONYM }, () => ({
          ...template!,
          id: crypto.randomUUID(),
          pseudonymHash: hash,
          manifestHash: crypto.randomUUID(),
        })),
      );
    await expectRejected(ready.body, "rate_limited");
  });
});
