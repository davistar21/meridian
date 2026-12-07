import {
  CaptureManifest,
  ZERO_HASH,
  chainStep,
  exportPublicJwk,
  hexEncode,
  sha256Hex,
  signManifest,
  utf8,
  type CaptureType,
  type IncidentType,
  type SignedManifest,
} from "@meridian/core";

/** One motion sample (devicemotion), relative to the capture start. */
export interface MotionSample {
  t: number; // ms since start (performance.now delta)
  a: [number, number, number] | null; // acceleration incl. gravity, m/s²
  r: [number, number, number] | null; // rotation rate, deg/s
}

export interface LocationFix {
  lat: number;
  lng: number;
  accuracyM: number;
  capturedAt: string;
}

interface ChunkRecord {
  index: number;
  byteLength: number;
  mediaSha256: string;
  sensorDigest: string;
  chainHash: string;
}

/**
 * Builds the capture chain as media arrives. Each chunk is hashed with the
 * motion samples recorded during it, and linked to the previous chunk:
 *   chainHash_i = SHA256(chainHash_{i-1} || mediaSha256_i || sensorDigest_i)
 * Cutting, reordering or swapping any chunk breaks every later link.
 */
export class EvidenceBuilder {
  private prev: Uint8Array = ZERO_HASH;
  private readonly parts: Uint8Array[] = [];
  private readonly chunks: ChunkRecord[] = [];
  private readonly sensorChunks: MotionSample[][] = [];
  private pending: Promise<void> = Promise.resolve();

  /** Chunks are processed strictly in arrival order, even though hashing is async. */
  addChunk(bytes: Uint8Array, motion: MotionSample[]): Promise<void> {
    this.pending = this.pending.then(async () => {
      const mediaSha256 = await sha256Hex(bytes);
      const sensorDigest = await sha256Hex(utf8(JSON.stringify(motion)));
      this.prev = await chainStep(this.prev, mediaSha256, sensorDigest);
      this.parts.push(bytes);
      this.sensorChunks.push(motion);
      this.chunks.push({
        index: this.chunks.length,
        byteLength: bytes.byteLength,
        mediaSha256,
        sensorDigest,
        chainHash: hexEncode(this.prev),
      });
    });
    return this.pending;
  }

  get sealedCount() {
    return this.chunks.length;
  }

  /** Wait for every chunk, then return the media file, sensor log and chain. */
  async finish(location: LocationFix | null) {
    await this.pending;
    if (this.chunks.length === 0) throw new Error("Nothing was recorded");
    const total = this.parts.reduce((n, p) => n + p.byteLength, 0);
    const media = new Uint8Array(total);
    let offset = 0;
    for (const p of this.parts) {
      media.set(p, offset);
      offset += p.byteLength;
    }
    const sensorLog = utf8(JSON.stringify({ version: 1, motion: this.sensorChunks, location }));
    return {
      media,
      sensorLog,
      chunks: [...this.chunks],
      chainHead: hexEncode(this.prev),
    };
  }
}

export interface ManifestInput {
  placeId: string;
  observerType: IncidentType;
  captureType: CaptureType;
  mimeType: string;
  startedAt: string;
  endedAt: string;
  monotonicDurationMs: number;
  location: LocationFix | null;
  evidence: Awaited<ReturnType<EvidenceBuilder["finish"]>>;
  keyPair: CryptoKeyPair;
}

/**
 * Sign the manifest with the device key. Place and type go inside the
 * signature (PRD v0.4), so neither can be changed after this point.
 */
export async function signCapture(input: ManifestInput): Promise<SignedManifest> {
  const { evidence } = input;
  const manifest = CaptureManifest.parse({
    version: 2,
    placeId: input.placeId,
    observerType: input.observerType,
    captureType: input.captureType,
    mimeType: input.mimeType,
    startedAt: input.startedAt,
    endedAt: input.endedAt,
    monotonicDurationMs: Math.round(input.monotonicDurationMs),
    location: input.location,
    chunks: evidence.chunks,
    chainHead: evidence.chainHead,
    media: { sha256: await sha256Hex(evidence.media), byteLength: evidence.media.byteLength },
    sensorLog: {
      sha256: await sha256Hex(evidence.sensorLog),
      byteLength: evidence.sensorLog.byteLength,
    },
    devicePublicKey: await exportPublicJwk(input.keyPair.publicKey),
  });
  return signManifest(input.keyPair.privateKey, manifest);
}
