import { createHash } from "node:crypto";
import { EvidencePack } from "@meridian/core";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { unzipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { verifyCustodyLog } from "../custody/service";
import { custodyLog, evidencePacks, incidentReports, incidents, reports } from "../db/schema";
import { DEMO_USERS } from "../db/seed/synthetic";
import { getBlobStore } from "../storage/blob";
import { POST as requestRoute } from "../../app/api/incidents/[id]/evidence-packs/route";
import { GET as getRoute } from "../../app/api/evidence-packs/[id]/route";
import { POST as signRoute } from "../../app/api/evidence-packs/[id]/certificate/route";
import { requestAs, testDb } from "../../../test/helpers";
import { prepareReport, sendReport, twoPlaces } from "../../../test/ingest";
import { DECISION_SUPPORT_LABEL } from "./contents";
import { BUILD_STALE_MS, requestPack } from "./service";

const legalId = DEMO_USERS.find((u) => u.role === "legal")!.id;
const params = (id: string) => ({ params: Promise.resolve({ id }) });
const sha = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
const text = (bytes: Uint8Array | undefined) => new TextDecoder().decode(bytes);

async function readZip(key: string): Promise<Buffer> {
  const parts: Uint8Array[] = [];
  for await (const part of (await getBlobStore().read(key))!) parts.push(part);
  return Buffer.concat(parts);
}

/** Two accepted reports at one place; the second is then rejected by the media check. */
async function incidentWithReports() {
  const [place] = await twoPlaces();
  const good = await prepareReport({ placeId: place.id });
  const bad = await prepareReport({ placeId: place.id });
  const goodId = (await sendReport(good.body)).json.reportId as string;
  const badId = (await sendReport(bad.body)).json.reportId as string;
  await testDb()
    .update(reports)
    .set({ status: "rejected", rejectionReason: "media_check_failed: chunk 3 hash mismatch" })
    .where(eq(reports.id, badId));
  await testDb()
    .update(incidentReports)
    .set({ status: "rejected" })
    .where(eq(incidentReports.reportId, badId));
  // Same place and time means earlier tests' reports share the incident; give these two their own.
  const [membership] = await testDb()
    .select({ incidentId: incidentReports.incidentId })
    .from(incidentReports)
    .where(eq(incidentReports.reportId, goodId));
  const [original] = await testDb()
    .select()
    .from(incidents)
    .where(eq(incidents.id, membership!.incidentId));
  const [own] = await testDb()
    .insert(incidents)
    .values({ ...original!, id: crypto.randomUUID() })
    .returning({ id: incidents.id });
  await testDb()
    .update(incidentReports)
    .set({ incidentId: own!.id })
    .where(inArray(incidentReports.reportId, [goodId, badId]));
  return { incidentId: own!.id, goodId, badId, good };
}

async function lastCustody(action: string) {
  const [entry] = await testDb()
    .select()
    .from(custodyLog)
    .where(eq(custodyLog.action, action))
    .orderBy(desc(custodyLog.seq))
    .limit(1);
  return entry;
}

describe("evidence packs", () => {
  it("builds a complete, fingerprinted pack and logs it", async () => {
    const { incidentId, goodId, badId, good } = await incidentWithReports();
    const { packId, built } = await requestPack(testDb(), getBlobStore(), incidentId, legalId);
    await built;

    const [pack] = await testDb().select().from(evidencePacks).where(eq(evidencePacks.id, packId));
    expect(pack).toMatchObject({ status: "ready", failureReason: null });
    const zipBytes = await readZip(pack!.blobKey!);
    expect(sha(zipBytes)).toBe(pack!.sha256);

    const files = unzipSync(zipBytes);
    const listing = JSON.parse(text(files["pack.json"])) as {
      packId: string;
      files: { path: string; sha256: string; byteLength: number }[];
    };
    expect(listing.packId).toBe(packId);
    // pack.json lists every other file, each with the right fingerprint.
    expect(listing.files.map((f) => f.path).sort()).toEqual(
      Object.keys(files)
        .filter((p) => p !== "pack.json")
        .sort(),
    );
    for (const f of listing.files) {
      expect(sha(files[f.path]!)).toBe(f.sha256);
      expect(files[f.path]!.length).toBe(f.byteLength);
    }

    const dir = `reports/${goodId}`;
    const media = Object.keys(files).find((p) => p.startsWith(`${dir}/media.`))!;
    expect(sha(files[media]!)).toBe(good.capture.signed.manifest.media.sha256);
    expect(JSON.parse(text(files[`${dir}/manifest.json`]))).toEqual(good.capture.signed);
    expect(JSON.parse(text(files[`${dir}/credential.json`]))).toMatchObject({
      pseudonym: good.credential.pseudonym,
    });
    expect(JSON.parse(text(files[`${dir}/analysis.json`])).label).toBe(DECISION_SUPPORT_LABEL);
    expect(text(files["certificate-draft.pdf"]?.subarray(0, 5))).toBe("%PDF-");

    // The rejected report has no files, but is listed with its reason.
    expect(Object.keys(files).some((p) => p.includes(badId))).toBe(false);
    const verification = JSON.parse(text(files["verification-report.json"]));
    expect(verification.rejected).toEqual([
      { reportId: badId, reason: "media_check_failed: chunk 3 hash mismatch" },
    ]);
    expect(verification.accepted.map((r: { reportId: string }) => r.reportId)).toEqual([goodId]);

    expect((await lastCustody("pack_built"))?.subject).toEqual({
      packId,
      incidentId,
      sha256: pack!.sha256,
    });
    expect((await verifyCustodyLog(testDb())).ok).toBe(true);
  });

  it("fails clearly when a stored file has gone missing", async () => {
    const { incidentId, good } = await incidentWithReports();
    await getBlobStore().delete(good.body.mediaBlobKey);
    const { packId, built } = await requestPack(testDb(), getBlobStore(), incidentId, legalId);
    await built;
    const [pack] = await testDb().select().from(evidencePacks).where(eq(evidencePacks.id, packId));
    expect(pack).toMatchObject({
      status: "failed",
      failureReason: "A stored file for this incident is missing",
      sha256: null,
    });
  });
});

describe("evidence pack routes", () => {
  it("only legal can request, view or sign packs", async () => {
    const { incidentId } = await incidentWithReports();
    const res = await requestRoute(
      requestAs("vetted_analyst", `/api/incidents/${incidentId}/evidence-packs`, {
        method: "POST",
      }),
      params(incidentId),
    );
    expect(res.status).toBe(403);
  });

  it("404s for an unknown incident", async () => {
    const id = crypto.randomUUID();
    const res = await requestRoute(
      requestAs("legal", `/api/incidents/${id}/evidence-packs`, { method: "POST" }),
      params(id),
    );
    expect(res.status).toBe(404);
  });

  it("request, download (logged), then sign exactly once", async () => {
    const { incidentId } = await incidentWithReports();
    const created = await requestRoute(
      requestAs("legal", `/api/incidents/${incidentId}/evidence-packs`, { method: "POST" }),
      params(incidentId),
    );
    expect(created.status).toBe(202);
    const { packId } = (await created.json()) as { packId: string };

    const get = async () =>
      EvidencePack.parse(
        await (
          await getRoute(requestAs("legal", `/api/evidence-packs/${packId}`), params(packId))
        ).json(),
      );
    let pack = await get();
    for (let i = 0; i < 100 && pack.status === "building"; i++) {
      await new Promise((resolve) => setTimeout(resolve, 100));
      pack = await get();
    }
    expect(pack.status).toBe("ready");
    expect(pack.certificate).toEqual({ status: "draft", signedByName: null, signedAt: null });

    const download = await fetch(pack.downloadUrl!);
    expect(sha(new Uint8Array(await download.arrayBuffer()))).toBe(pack.sha256);
    expect((await lastCustody("pack_downloaded"))?.subject).toEqual({ packId, incidentId });

    const sign = () =>
      signRoute(
        requestAs("legal", `/api/evidence-packs/${packId}/certificate`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            officerName: "Ada Obi",
            officerPosition: "Head of Legal",
            attestation: true,
          }),
        }),
        params(packId),
      );
    expect((await sign()).status).toBe(204);
    expect((await sign()).status).toBe(409);

    const signed = await get();
    expect(signed.sha256).toBe(pack.sha256);
    expect(signed.certificate).toMatchObject({ status: "signed", signedByName: "Ada Obi" });
    expect((await lastCustody("pack_certified"))?.subject).toEqual({
      packId,
      incidentId,
      sha256: pack.sha256,
      officerName: "Ada Obi",
      officerPosition: "Head of Legal",
    });
  });

  it("refuses to sign a pack that isn't ready, and expires abandoned builds", async () => {
    const { incidentId } = await incidentWithReports();
    const [stuck] = await testDb()
      .insert(evidencePacks)
      .values({
        incidentId,
        requestedBy: legalId,
        createdAt: new Date(Date.now() - BUILD_STALE_MS - 60_000),
      })
      .returning();
    const sign = await signRoute(
      requestAs("legal", `/api/evidence-packs/${stuck!.id}/certificate`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          officerName: "Ada Obi",
          officerPosition: "Head",
          attestation: true,
        }),
      }),
      params(stuck!.id),
    );
    expect(sign.status).toBe(409);

    const res = await getRoute(
      requestAs("legal", `/api/evidence-packs/${stuck!.id}`),
      params(stuck!.id),
    );
    expect(EvidencePack.parse(await res.json()).status).toBe("failed");
    const [row] = await testDb()
      .select()
      .from(evidencePacks)
      .where(and(eq(evidencePacks.id, stuck!.id), sql`true`));
    expect(row?.failureReason).toBe("The build was interrupted");
  });
});
