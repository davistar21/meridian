import {
  type CaptureManifest,
  ZERO_HASH,
  chainStep,
  exportPublicJwk,
  generateDeviceKey,
  hexEncode,
  sha256Hex,
  signManifest,
} from "@meridian/core";

/** One recorded "video": chunk bytes, sensor log bytes, and the whole file. */
export async function fakeRecording(pieces = 3) {
  const chunks = Array.from({ length: pieces }, (_, i) =>
    new TextEncoder().encode(`video chunk ${i} ${crypto.randomUUID()}`),
  );
  const sensorLog = new TextEncoder().encode(
    JSON.stringify({ accel: [0.1, 0.2], id: crypto.randomUUID() }),
  );
  const media = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0));
  let offset = 0;
  for (const c of chunks) {
    media.set(c, offset);
    offset += c.length;
  }
  return { chunks, sensorLog, media };
}

/** Build and sign a v2 manifest the way the capture screen will. */
export async function signedCapture(opts: {
  placeId: string;
  startedAt: string;
  endedAt?: string;
  recording?: Awaited<ReturnType<typeof fakeRecording>>;
  keys?: CryptoKeyPair;
  observerType?: CaptureManifest["observerType"];
}) {
  const recording = opts.recording ?? (await fakeRecording());
  const keys = opts.keys ?? (await generateDeviceKey());
  const sensorDigest = await sha256Hex(recording.sensorLog);
  let prev = ZERO_HASH;
  const chunks = [];
  for (const [index, chunk] of recording.chunks.entries()) {
    const mediaSha256 = await sha256Hex(chunk);
    prev = await chainStep(prev, mediaSha256, sensorDigest);
    chunks.push({
      index,
      byteLength: chunk.length,
      mediaSha256,
      sensorDigest,
      chainHash: hexEncode(prev),
    });
  }
  const endedAt = opts.endedAt ?? new Date(Date.parse(opts.startedAt) + 6_000).toISOString();
  const manifest: CaptureManifest = {
    version: 2,
    placeId: opts.placeId,
    observerType: opts.observerType ?? "ballot_snatching",
    captureType: "video",
    mimeType: "video/webm",
    startedAt: opts.startedAt,
    endedAt,
    monotonicDurationMs: Date.parse(endedAt) - Date.parse(opts.startedAt),
    location: { lat: 6.5244, lng: 3.3792, accuracyM: 12, capturedAt: opts.startedAt },
    chunks,
    chainHead: hexEncode(prev),
    media: { sha256: await sha256Hex(recording.media), byteLength: recording.media.length },
    sensorLog: { sha256: sensorDigest, byteLength: recording.sensorLog.length },
    devicePublicKey: await exportPublicJwk(keys.publicKey),
  };
  return { signed: await signManifest(keys.privateKey, manifest), recording, keys };
}
