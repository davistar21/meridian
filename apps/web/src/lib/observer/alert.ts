import type { PseudonymCredential } from "@meridian/core";
import { ApiRequestError } from "@/lib/api/client";
import { api } from "@/lib/api/endpoints";
import { idb, KV } from "./idb";
import { listOutbox, readLabel } from "./outbox";
import { openJson, sealJson, type Sealed } from "./vault";

/**
 * The silent alert behind the safety PIN. It waits on the phone, sealed and
 * under a name that says nothing, until there is signal; the next time the app
 * is open (with either PIN) it goes out. Nothing on screen ever mentions it.
 */
const PENDING = "sync";

interface PendingAlert {
  issuerKeyId: string;
  openedAt: string;
}

/**
 * One code name only, even when the observer covers several wards: alerts for
 * all of them at the same moment would show they belong to one person. The
 * ward of the latest report is the best guess at where they are.
 */
async function likelyCredential(key: CryptoKey, credentials: readonly PseudonymCredential[]) {
  const [latest] = await listOutbox();
  const wardId = latest && (await readLabel(key, latest))?.wardId;
  return credentials.find((c) => c.wardId === wardId) ?? credentials[0];
}

/** Note that the safety PIN was typed. `sendAlert` delivers it. */
export async function raiseAlert(key: CryptoKey, credentials: readonly PseudonymCredential[]) {
  const credential = await likelyCredential(key, credentials);
  if (!credential) return;
  const alert: PendingAlert = {
    issuerKeyId: credential.issuerKeyId,
    openedAt: new Date().toISOString(),
  };
  await idb.put(KV, await sealJson(key, alert), PENDING);
}

/** Deliver a waiting alert, if there is one. Never throws; keeps it for later when offline. */
export async function sendAlert(key: CryptoKey, credentials: readonly PseudonymCredential[]) {
  try {
    const sealed = await idb.get<Sealed>(KV, PENDING);
    if (!sealed) return;
    const { issuerKeyId, openedAt } = await openJson<PendingAlert>(key, sealed);
    const credential = credentials.find((c) => c.issuerKeyId === issuerKeyId);
    if (credential) {
      try {
        await api.safetyAlerts.raise({ credential, openedAt });
      } catch (err) {
        // Only a refused credential is final. Anything else may work next time.
        if (!(err instanceof ApiRequestError && err.info.code === "verification_failed")) return;
      }
    }
    await idb.delete(KV, PENDING);
  } catch {
    // Never let this show on the calculator.
  }
}
