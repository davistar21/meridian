import "server-only";
import { asc, eq, inArray, or, sql } from "drizzle-orm";
import type { Db } from "../db/connect";
import {
  custodyLog,
  incidentReports,
  incidents,
  issuerKeys,
  jobs,
  reports,
  uploads,
} from "../db/schema";
import type { BlobStore } from "../storage/blob";
import { renderCertificate } from "./certificate";
import type { ZipEntry, ZipFileRecord } from "./zip";

export const DECISION_SUPPORT_LABEL =
  "DECISION SUPPORT ONLY. Automated analysis; not evidence of fact.";

const EXTENSIONS: Record<string, string> = {
  "video/webm": "webm",
  "video/mp4": "mp4",
  "image/jpeg": "jpg",
  "image/png": "png",
  "audio/webm": "webm",
  "audio/ogg": "ogg",
  "audio/mp4": "m4a",
  "application/json": "json",
  "application/x-ndjson": "ndjson",
};

const extensionFor = (mimeType: string | undefined) =>
  (mimeType && EXTENSIONS[(mimeType.split(";")[0] ?? "").trim()]) ?? "bin";

const json = (value: unknown) => new TextEncoder().encode(`${JSON.stringify(value, null, 2)}\n`);

export type PackData = Awaited<ReturnType<typeof gatherPack>>;

/** Everything a pack needs, read in one go so the pack is a consistent snapshot. */
export async function gatherPack(db: Db, incidentId: string) {
  const [incident] = await db.select().from(incidents).where(eq(incidents.id, incidentId));
  if (!incident) return null;

  const rows = await db
    .select({ report: reports, membership: incidentReports })
    .from(incidentReports)
    .innerJoin(reports, eq(reports.id, incidentReports.reportId))
    .where(eq(incidentReports.incidentId, incidentId))
    .orderBy(asc(incidentReports.capturedAt));

  const isRejected = (r: (typeof rows)[number]) =>
    r.report.status === "rejected" || r.membership.status === "rejected";
  const good = rows.filter((r) => !isRejected(r));
  const rejected = rows.filter(isRejected);

  const blobKeys = good.flatMap((r) =>
    [r.report.mediaBlobKey, r.report.sensorLogBlobKey, r.report.voiceNoteBlobKey].filter(
      (k): k is string => k !== null,
    ),
  );
  const mimeTypes = new Map(
    blobKeys.length === 0
      ? []
      : (
          await db
            .select({ key: uploads.blobKey, mimeType: uploads.mimeType })
            .from(uploads)
            .where(inArray(uploads.blobKey, blobKeys))
        ).map((u) => [u.key, u.mimeType]),
  );

  const jobIds = good
    .map((r) => r.report.verifyMediaJobId)
    .filter((id): id is string => id !== null);
  const mediaChecks = new Map(
    jobIds.length === 0
      ? []
      : (
          await db
            .select({ id: jobs.id, status: jobs.status, result: jobs.result })
            .from(jobs)
            .where(inArray(jobs.id, jobIds))
        ).map((j) => [j.id, { status: j.status, result: j.result }]),
  );

  const keyIds = [...new Set(good.map((r) => r.report.issuerKeyId))];
  const keys =
    keyIds.length === 0
      ? []
      : await db
          .select({
            id: issuerKeys.id,
            wardId: issuerKeys.wardId,
            electionDate: issuerKeys.electionDate,
            publicKeySpki: issuerKeys.publicKeySpki,
          })
          .from(issuerKeys)
          .where(inArray(issuerKeys.id, keyIds));

  const reportIds = rows.map((r) => r.report.id);
  const custody = await db
    .select()
    .from(custodyLog)
    .where(
      or(
        sql`${custodyLog.subject}->>'incidentId' = ${incidentId}`,
        reportIds.length === 0
          ? undefined
          : inArray(sql<string>`${custodyLog.subject}->>'reportId'`, reportIds),
      ),
    )
    .orderBy(asc(custodyLog.seq));

  return { incident, good, rejected, mimeTypes, mediaChecks, keys, custody };
}

async function blobBody(store: BlobStore, key: string): Promise<AsyncIterable<Uint8Array>> {
  const body = await store.read(key);
  if (!body) throw new PackSourceMissing(key);
  return body;
}

/** A stored file the pack needs has gone; the pack fails rather than ship incomplete. */
export class PackSourceMissing extends Error {
  constructor(readonly blobKey: string) {
    super("a stored file for this incident is missing");
    this.name = "PackSourceMissing";
  }
}

const README = `Meridian evidence pack

pack.json                 Every file in this pack with its SHA-256 fingerprint.
certificate-draft.pdf     DRAFT Section 84 certificate for the responsible officer to sign by hand.
verification-report.json  What was checked for each report, and which reports were rejected and why.
custody-log.json          Tamper-evident log entries for this incident (each links to the one before).
issuer-keys/              Public keys that prove each observer's code name was issued for that ward and day.
reports/<id>/             Per report: original media, signed manifest, credential, sensor log,
                          and analysis.json (DECISION SUPPORT ONLY, not evidence).

Check everything offline with the Meridian verifier: npx meridian-verify <pack.zip>
`;

/** The files of one pack, in order. Hashes of earlier files feed the certificate and pack.json. */
export function packEntries(
  store: BlobStore,
  data: PackData & object,
  meta: { packId: string; generatedAt: Date },
) {
  return async function* (written: readonly ZipFileRecord[]): AsyncIterable<ZipEntry> {
    yield { path: "README.txt", body: new TextEncoder().encode(README) };

    for (const key of data.keys) {
      yield { path: `issuer-keys/${key.id}.json`, body: json(key) };
    }

    for (const { report, membership } of data.good) {
      const dir = `reports/${report.id}`;
      yield { path: `${dir}/manifest.json`, body: json(report.signedManifest) };
      yield {
        path: `${dir}/credential.json`,
        body: json({
          pseudonym: report.pseudonym,
          signature: report.pseudonymSignature,
          issuerKeyId: report.issuerKeyId,
          wardId: report.wardId,
          electionDate: report.electionDate,
        }),
      };
      const media = report.mediaBlobKey;
      yield {
        path: `${dir}/media.${extensionFor(data.mimeTypes.get(media))}`,
        body: await blobBody(store, media),
      };
      const sensor = report.sensorLogBlobKey;
      yield {
        path: `${dir}/sensor-log.${extensionFor(data.mimeTypes.get(sensor))}`,
        body: await blobBody(store, sensor),
      };
      if (report.voiceNoteBlobKey) {
        const voice = report.voiceNoteBlobKey;
        yield {
          path: `${dir}/voice-note.${extensionFor(data.mimeTypes.get(voice))}`,
          body: await blobBody(store, voice),
        };
      }
      if (report.noteText) {
        yield { path: `${dir}/note.txt`, body: new TextEncoder().encode(report.noteText) };
      }
      yield {
        path: `${dir}/analysis.json`,
        body: json({
          label: DECISION_SUPPORT_LABEL,
          liveness: membership.liveness,
          classifier: membership.classifier,
        }),
      };
    }

    yield {
      path: "verification-report.json",
      body: json({
        incidentId: data.incident.id,
        generatedAt: meta.generatedAt.toISOString(),
        accepted: data.good.map(({ report }) => ({
          reportId: report.id,
          status: report.status,
          capturedAt: report.capturedAt.toISOString(),
          receivedAt: report.receivedAt.toISOString(),
          deviceThumbprint: report.deviceThumbprint,
          checkedOnReceipt: [
            "code name signed by the ward's issuer key",
            "code name issued for this ward and election day",
            "phone signature over the manifest",
            "chain of fingerprints across every video piece",
            "capture times inside the election window",
            "place inside the code name's ward",
            "uploaded files match the declared size",
          ],
          mediaCheck: report.verifyMediaJobId
            ? (data.mediaChecks.get(report.verifyMediaJobId) ?? null)
            : null,
        })),
        rejected: data.rejected.map(({ report }) => ({
          reportId: report.id,
          reason: report.rejectionReason,
        })),
      }),
    };

    yield {
      path: "custody-log.json",
      body: json(
        data.custody.map((e) => ({
          seq: e.seq,
          at: e.at.toISOString(),
          actorUserId: e.actorUserId,
          action: e.action,
          subject: e.subject,
          prevHash: e.prevHash,
          hash: e.hash,
        })),
      ),
    };

    yield {
      path: "certificate-draft.pdf",
      body: await renderCertificate({
        packId: meta.packId,
        incidentId: data.incident.id,
        generatedAt: meta.generatedAt,
        files: written.filter((f) => f.path.startsWith("reports/")),
      }),
    };

    yield {
      path: "pack.json",
      body: json({
        packId: meta.packId,
        incidentId: data.incident.id,
        generatedAt: meta.generatedAt.toISOString(),
        files: [...written],
      }),
    };
  };
}
