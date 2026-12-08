import { CreateUploadResponse, toArrayBuffer } from "@meridian/core";
import { POST as createUpload } from "../src/app/api/uploads/route";
import { POST as submit } from "../src/app/api/reports/route";
import { pollingUnits } from "../src/server/db/schema";
import { signedCapture } from "./capture";
import { noParams, testDb } from "./helpers";
import { electionDateCoveringNow, issueCredential, jsonRequest } from "./trust";

type Credential = Awaited<ReturnType<typeof issueCredential>>;

/** Two polling units in different wards. */
export async function twoPlaces() {
  const units = await testDb().select().from(pollingUnits);
  const a = units[0]!;
  const b = units.find((u) => u.wardId !== a.wardId)!;
  return [a, b] as const;
}

/** Ask for a locker like the phone does, and (optionally) upload the bytes into it. */
export async function uploadFile(
  credential: Credential,
  kind: "media" | "sensor_log" | "voice_note",
  bytes: Uint8Array,
  declared: { sha256: string; byteLength: number },
  opts: { put?: Uint8Array | false; mimeType?: string } = {},
) {
  const mimeType = opts.mimeType ?? (kind === "media" ? "video/webm" : "application/json");
  const res = await createUpload(
    jsonRequest(null, "/api/uploads", "POST", { credential, kind, ...declared, mimeType }),
    noParams,
  );
  if (res.status !== 201) throw new Error(`upload slot refused: ${res.status}`);
  const slot = CreateUploadResponse.parse(await res.json());
  if (opts.put !== false) {
    const put = await fetch(slot.uploadUrl, {
      method: "PUT",
      headers: { ...slot.headers, "content-type": mimeType },
      body: toArrayBuffer(opts.put ?? bytes),
    });
    if (put.status !== 201) throw new Error(`upload PUT failed: ${put.status}`);
  }
  return slot.blobKey;
}

/** Everything an observer's phone does up to (not including) sending the report. */
export async function prepareReport(opts: { credential?: Credential; placeId?: string } = {}) {
  const [place] = await twoPlaces();
  const credential =
    opts.credential ?? (await issueCredential(place.wardId, electionDateCoveringNow()));
  const capture = await signedCapture({
    placeId: opts.placeId ?? place.id,
    startedAt: new Date(Date.now() - 60_000).toISOString(),
  });
  const { manifest } = capture.signed;
  const mediaBlobKey = await uploadFile(
    credential,
    "media",
    capture.recording.media,
    manifest.media,
  );
  const sensorLogBlobKey = await uploadFile(
    credential,
    "sensor_log",
    capture.recording.sensorLog,
    manifest.sensorLog,
  );
  return {
    credential,
    capture,
    body: {
      credential,
      signedManifest: capture.signed,
      mediaBlobKey,
      sensorLogBlobKey,
      duress: false,
    },
  };
}

export async function sendReport(body: unknown) {
  const res = await submit(jsonRequest(null, "/api/reports", "POST", body), noParams);
  return { status: res.status, json: (await res.json()) as Record<string, unknown> };
}
