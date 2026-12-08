import "server-only";
import type {
  EvidencePack as EvidencePackSchema,
  SignCertificateRequest as SignSchema,
} from "@meridian/core";
import type { z } from "zod";

type EvidencePack = z.infer<typeof EvidencePackSchema>;
type SignCertificateRequest = z.infer<typeof SignSchema>;
import { and, eq, isNull, lt } from "drizzle-orm";
import { recordAccess, recordAccessInTx } from "../custody/service";
import type { Db } from "../db/connect";
import { evidencePacks, incidents } from "../db/schema";
import { conflict, notFound } from "../http/errors";
import { logger } from "../logger";
import type { BlobStore } from "../storage/blob";
import { gatherPack, packEntries, PackSourceMissing } from "./contents";
import { writeZip } from "./zip";

/** Download links live as long as upload links. */
export const DOWNLOAD_URL_TTL_SECONDS = 30 * 60;

/**
 * Packs are built in the background by this server. A server restart
 * abandons a build; one still "building" after this long is marked failed so
 * the officer knows to generate it again.
 */
export const BUILD_STALE_MS = 60 * 60 * 1000;

type PackRow = typeof evidencePacks.$inferSelect;

/** Create the pack record and start building. `built` is exposed for tests; routes ignore it. */
export async function requestPack(
  db: Db,
  store: BlobStore,
  incidentId: string,
  requestedBy: string,
): Promise<{ packId: string; built: Promise<void> }> {
  const [incident] = await db
    .select({ id: incidents.id })
    .from(incidents)
    .where(eq(incidents.id, incidentId));
  if (!incident) throw notFound("Incident");

  const [pack] = await db
    .insert(evidencePacks)
    .values({ incidentId, requestedBy })
    .returning({ id: evidencePacks.id, createdAt: evidencePacks.createdAt });
  if (!pack) throw new Error("evidence pack insert failed");

  const built = buildPack(db, store, pack.id, incidentId, requestedBy, pack.createdAt);
  return { packId: pack.id, built };
}

async function buildPack(
  db: Db,
  store: BlobStore,
  packId: string,
  incidentId: string,
  requestedBy: string,
  generatedAt: Date,
): Promise<void> {
  const blobKey = `evidence-packs/${packId}.zip`;
  try {
    const data = await gatherPack(db, incidentId);
    if (!data) throw new Error("incident vanished");
    const zip = await writeZip(store, blobKey, packEntries(store, data, { packId, generatedAt }));

    await db.transaction(async (tx) => {
      await tx
        .update(evidencePacks)
        .set({ status: "ready", blobKey, sha256: zip.sha256, finishedAt: new Date() })
        .where(and(eq(evidencePacks.id, packId), eq(evidencePacks.status, "building")));
      await recordAccessInTx(tx, {
        actorUserId: requestedBy,
        action: "pack_built",
        subject: { packId, incidentId, sha256: zip.sha256 },
      });
    });
  } catch (err) {
    const reason =
      err instanceof PackSourceMissing
        ? "A stored file for this incident is missing"
        : "The pack could not be built";
    logger.error({ err, packId }, "evidence pack build failed");
    await db
      .update(evidencePacks)
      .set({ status: "failed", failureReason: reason, finishedAt: new Date() })
      .where(eq(evidencePacks.id, packId));
    await store.delete(blobKey).catch(() => undefined);
  }
}

/** Mark builds abandoned by a restart as failed. */
async function expireStaleBuild(db: Db, pack: PackRow, now: Date): Promise<PackRow> {
  if (pack.status !== "building" || now.getTime() - pack.createdAt.getTime() < BUILD_STALE_MS) {
    return pack;
  }
  const [updated] = await db
    .update(evidencePacks)
    .set({ status: "failed", failureReason: "The build was interrupted", finishedAt: now })
    .where(
      and(
        eq(evidencePacks.id, pack.id),
        eq(evidencePacks.status, "building"),
        lt(evidencePacks.createdAt, new Date(now.getTime() - BUILD_STALE_MS)),
      ),
    )
    .returning();
  return updated ?? pack;
}

/**
 * Pack status. When ready, a fresh 30-minute download link is made and that
 * hand-out is written to the custody log.
 */
export async function getPack(
  db: Db,
  store: BlobStore,
  packId: string,
  viewerUserId: string,
  now = new Date(),
): Promise<EvidencePack> {
  const [found] = await db.select().from(evidencePacks).where(eq(evidencePacks.id, packId));
  if (!found) throw notFound("Evidence pack");
  const pack = await expireStaleBuild(db, found, now);

  let downloadUrl: string | null = null;
  if (pack.status === "ready" && pack.blobKey) {
    downloadUrl = await store.createDownloadUrl(pack.blobKey, {
      ttlSeconds: DOWNLOAD_URL_TTL_SECONDS,
    });
    await recordAccess(db, {
      actorUserId: viewerUserId,
      action: "pack_downloaded",
      subject: { packId: pack.id, incidentId: pack.incidentId },
    });
  }

  return {
    id: pack.id,
    incidentId: pack.incidentId,
    status: pack.status,
    createdAt: pack.createdAt.toISOString(),
    sha256: pack.sha256,
    downloadUrl,
    certificate: {
      status: pack.signedAt ? "signed" : "draft",
      signedByName: pack.signedByName,
      signedAt: pack.signedAt?.toISOString() ?? null,
    },
  };
}

/**
 * The officer attests the draft certificate. Once only. The zip is never
 * changed; their name, position and the pack's hash go into the custody log.
 */
export async function signCertificate(
  db: Db,
  packId: string,
  signerUserId: string,
  input: SignCertificateRequest,
  now = new Date(),
): Promise<void> {
  await db.transaction(async (tx) => {
    const [pack] = await tx
      .select()
      .from(evidencePacks)
      .where(eq(evidencePacks.id, packId))
      .for("update");
    if (!pack) throw notFound("Evidence pack");
    if (pack.status !== "ready" || !pack.sha256) throw conflict("The pack is not ready to sign");
    if (pack.signedAt) throw conflict("This certificate is already signed");

    await tx
      .update(evidencePacks)
      .set({
        signedByUserId: signerUserId,
        signedByName: input.officerName,
        signedByPosition: input.officerPosition,
        signedAt: now,
      })
      .where(and(eq(evidencePacks.id, packId), isNull(evidencePacks.signedAt)));
    await recordAccessInTx(tx, {
      actorUserId: signerUserId,
      action: "pack_certified",
      subject: {
        packId,
        incidentId: pack.incidentId,
        sha256: pack.sha256,
        officerName: input.officerName,
        officerPosition: input.officerPosition,
      },
    });
  });
}
