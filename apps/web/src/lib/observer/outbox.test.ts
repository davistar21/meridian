import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EvidenceBuilder, signCapture } from "./evidence";
import { resetIdbForTests } from "./idb";
import { enqueue, flushOutbox, listOutbox } from "./outbox";
import { api } from "@/lib/api/endpoints";
import { createVault, deviceKey } from "./vault";

const credential = {
  pseudonym: "cHNldWRvbnlt",
  signature: "c2ln",
  issuerKeyId: "ik-1",
  wardId: "00000000-0000-4000-8000-0000000000a3",
  electionDate: "2027-01-16",
};

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  resetIdbForTests();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

async function queueOne(wardId?: string) {
  const { key } = await createVault("1234", "9999", 1_000);
  const b = new EvidenceBuilder();
  await b.addChunk(new Uint8Array([1, 2, 3]), []);
  const evidence = await b.finish(null);
  const signedManifest = await signCapture({
    placeId: "00000000-0000-4000-8000-0000000d0002",
    observerType: "vote_buying",
    captureType: "photo",
    mimeType: "image/jpeg",
    startedAt: "2027-01-16T09:00:00.000Z",
    endedAt: "2027-01-16T09:00:01.000Z",
    monotonicDurationMs: 1000,
    location: null,
    evidence,
    keyPair: await deviceKey(),
  });
  await enqueue(
    key,
    { signedManifest, note: null, duress: false, ...(wardId ? { wardId } : {}) },
    evidence.media,
    evidence.sensorLog,
  );
  return key;
}

describe("outbox", () => {
  it("stores the report encrypted, with nothing readable in the clear", async () => {
    await queueOne();
    const [item] = await listOutbox();
    expect(item?.status).toBe("waiting");
    expect(JSON.stringify(item)).not.toContain("vote_buying");
  });

  it("sends, then wipes the evidence and keeps a receipt", async () => {
    vi.stubEnv("NEXT_PUBLIC_API_MOCKS", "noah");
    const key = await queueOne();
    await flushOutbox(key, [credential]);
    const [item] = await listOutbox();
    expect(item?.status).toBe("sent");
    expect(item?.media).toBeUndefined();
    expect(item?.details).toBeUndefined();
  });

  it("stays waiting when offline", async () => {
    vi.stubEnv("NEXT_PUBLIC_API_MOCKS", "none");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    const key = await queueOne();
    await flushOutbox(key, [credential]);
    const [item] = await listOutbox();
    expect(item?.status).toBe("waiting");
    expect(item?.problem).toBe("offline");
    expect(item?.attempts).toBe(1);
  });

  it("sends each report with the credential for its place's ward", async () => {
    vi.stubEnv("NEXT_PUBLIC_API_MOCKS", "noah");
    const submit = vi.spyOn(api.reports, "submit");
    const otherWard = {
      ...credential,
      issuerKeyId: "ik-2",
      wardId: "00000000-0000-4000-8000-0000000000a4",
    };
    const key = await queueOne(otherWard.wardId);
    await flushOutbox(key, [credential, otherWard]);
    expect(submit.mock.calls[0]?.[0].credential).toEqual(otherWard);
    submit.mockRestore();
  });
});
