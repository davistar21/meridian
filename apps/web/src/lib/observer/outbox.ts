import type {
  CaptureType,
  IncidentType,
  PseudonymCredential,
  SignedManifest,
} from "@meridian/core";
import { ApiRequestError } from "@/lib/api/client";
import { api } from "@/lib/api/endpoints";
import { isMocked } from "@/lib/api/mode";
import { sendAlert } from "./alert";
import { idb, OUTBOX } from "./idb";
import { openBytes, openJson, sealBytes, sealJson, type Sealed } from "./vault";

/**
 * Reports waiting to send. Everything that says what or where is encrypted
 * with the vault key; only the status and time are stored in the clear, so the
 * list can show "2 waiting" before anything is decrypted. Media and sensor
 * data are deleted as soon as the server confirms the report.
 */

export type OutboxStatus = "waiting" | "sending" | "sent" | "rejected";

interface Details {
  signedManifest: SignedManifest;
  note: string | null;
  duress: boolean;
  /** The place's ward, so the report goes with that ward's credential. Absent on older items. */
  wardId?: string;
}

export interface OutboxItem {
  id: string;
  createdAt: string;
  status: OutboxStatus;
  attempts: number;
  /** Our own words, never server text. */
  problem: "offline" | "rejected" | null;
  sentAt?: string;
  details?: Sealed;
  media?: Sealed;
  sensorLog?: Sealed;
  blobKeys?: { media?: string; sensorLog?: string };
  /**
   * What the report was about, sealed with the PIN key like everything else,
   * so the outbox can say "Vote buying, photo" instead of just a time. It is
   * kept on the receipt after sending; the evidence itself is not.
   */
  label?: Sealed;
}

export interface OutboxLabel {
  observerType: IncidentType;
  placeId: string;
  captureType: CaptureType;
  /** Absent on older items. */
  wardId?: string;
}

/** Opens an item's label, or null for items saved before labels existed. */
export async function readLabel(key: CryptoKey, item: OutboxItem): Promise<OutboxLabel | null> {
  if (!item.label) return null;
  try {
    return await openJson<OutboxLabel>(key, item.label);
  } catch {
    return null;
  }
}

export async function enqueue(
  key: CryptoKey,
  input: { signedManifest: SignedManifest; note: string | null; duress: boolean; wardId?: string },
  media: Uint8Array,
  sensorLog: Uint8Array,
): Promise<OutboxItem> {
  const item: OutboxItem = {
    id: crypto.randomUUID(),
    createdAt: new Date().toISOString(),
    status: "waiting",
    attempts: 0,
    problem: null,
    details: await sealJson(key, input satisfies Details),
    media: await sealBytes(key, media),
    sensorLog: await sealBytes(key, sensorLog),
    blobKeys: {},
    label: await sealJson(key, {
      observerType: input.signedManifest.manifest.observerType,
      placeId: input.signedManifest.manifest.placeId,
      captureType: input.signedManifest.manifest.captureType,
      ...(input.wardId ? { wardId: input.wardId } : {}),
    } satisfies OutboxLabel),
  };
  await idb.put(OUTBOX, item);
  return item;
}

export async function listOutbox(): Promise<OutboxItem[]> {
  const items = await idb.all<OutboxItem>(OUTBOX);
  return items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

async function upload(
  credential: PseudonymCredential,
  kind: "media" | "sensor_log",
  bytes: ArrayBuffer,
  sha256: string,
  mimeType: string,
): Promise<string> {
  const target = (
    await api.uploads.create({ credential, kind, sha256, byteLength: bytes.byteLength, mimeType })
  ).data;
  // A mocked upload target is never real; skip the PUT.
  if (!isMocked("uploads.create")) {
    const res = await fetch(target.uploadUrl, {
      method: "PUT",
      headers: target.headers,
      body: bytes,
      credentials: "omit",
    });
    if (!res.ok) throw new ApiRequestError("network", "Upload failed");
  }
  return target.blobKey;
}

/** Try to send one item. Leaves it waiting on a network problem; keeps blob keys to resume. */
async function sendOne(
  key: CryptoKey,
  credentials: PseudonymCredential[],
  item: OutboxItem,
  duress: boolean,
) {
  if (!item.details || !item.media || !item.sensorLog) return;
  const details = await openJson<Details>(key, item.details);
  const credential = credentials.find((c) => c.wardId === details.wardId) ?? credentials[0];
  if (!credential) return;
  const { manifest } = details.signedManifest;
  item.status = "sending";
  item.attempts += 1;
  await idb.put(OUTBOX, item);

  try {
    const keys = (item.blobKeys ??= {});
    keys.media ??= await upload(
      credential,
      "media",
      await openBytes(key, item.media),
      manifest.media.sha256,
      manifest.mimeType,
    );
    await idb.put(OUTBOX, item);
    keys.sensorLog ??= await upload(
      credential,
      "sensor_log",
      await openBytes(key, item.sensorLog),
      manifest.sensorLog.sha256,
      "application/json",
    );
    await idb.put(OUTBOX, item);

    const res = (
      await api.reports.submit({
        credential,
        signedManifest: details.signedManifest,
        mediaBlobKey: keys.media,
        sensorLogBlobKey: keys.sensorLog,
        ...(details.note ? { note: { text: details.note } } : {}),
        duress: details.duress || duress,
      })
    ).data;

    // Received: wipe the evidence from the phone, keep only a dated receipt.
    const receipt: OutboxItem = {
      id: item.id,
      createdAt: item.createdAt,
      status: res.status === "rejected" ? "rejected" : "sent",
      attempts: item.attempts,
      problem: res.status === "rejected" ? "rejected" : null,
      sentAt: new Date().toISOString(),
      ...(item.label ? { label: item.label } : {}),
    };
    await idb.put(OUTBOX, receipt);
  } catch (err) {
    const rejected =
      err instanceof ApiRequestError && err.kind === "api" && (err.info.status ?? 500) < 500;
    item.status = rejected ? "rejected" : "waiting";
    item.problem = rejected ? "rejected" : "offline";
    await idb.put(OUTBOX, item);
  }
}

let running: Promise<void> | null = null;

/**
 * Send everything waiting, one at a time. Safe to call often; runs once at a
 * time. `duress`: the safety PIN is active. A waiting safety alert goes first
 * and never queues behind an upload.
 */
export async function flushOutbox(
  key: CryptoKey,
  credentials: PseudonymCredential[],
  duress = false,
): Promise<void> {
  const alert = sendAlert(key, credentials);
  running ??= (async () => {
    try {
      for (const item of await listOutbox()) {
        if (item.status === "waiting" || item.status === "sending") {
          await sendOne(key, credentials, item, duress);
        }
      }
    } finally {
      running = null;
    }
  })();
  await Promise.all([alert, running]);
}

/** Remove receipts of sent reports from the list. */
export async function clearSent() {
  for (const item of await listOutbox()) {
    if (item.status === "sent") await idb.delete(OUTBOX, item.id);
  }
}
