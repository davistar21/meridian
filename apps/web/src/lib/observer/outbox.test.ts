import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EvidenceBuilder, signCapture } from "./evidence";
import { resetIdbForTests } from "./idb";
import { raiseAlert } from "./alert";
import { enqueue, flushOutbox, listOutbox } from "./outbox";
import { ApiRequestError } from "@/lib/api/client";
import { api } from "@/lib/api/endpoints";
import { createVault, deviceKey, unlockVault } from "./vault";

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
    keyPair: await deviceKey(key, "ik-1"),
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

  it.each([false, true])("says whether the safety PIN was active: %s", async (duress) => {
    vi.stubEnv("NEXT_PUBLIC_API_MOCKS", "all");
    const submit = vi.spyOn(api.reports, "submit");
    await flushOutbox(await queueOne(), [credential], duress);
    expect(submit.mock.calls.map(([body]) => body.duress)).toEqual([duress]);
    submit.mockRestore();
  });
});

describe("safety alert", () => {
  const otherWard = {
    ...credential,
    issuerKeyId: "ik-2",
    wardId: "00000000-0000-4000-8000-0000000000a4",
  };
  const ok = { data: { ok: true as const }, mocked: false };
  const raise = vi.spyOn(api.safetyAlerts, "raise");
  beforeEach(() => {
    raise.mockReset().mockResolvedValue(ok);
  });

  it("goes out once, even with no reports waiting", async () => {
    const { key } = await createVault("1234", "9999", 1_000);
    await raiseAlert(key, [credential]);
    await flushOutbox(key, [credential], true);
    await flushOutbox(key, [credential], true);
    expect(raise).toHaveBeenCalledTimes(1);
    expect(raise.mock.calls[0]?.[0].credential).toEqual(credential);
  });

  it("is never sent when the normal PIN is used", async () => {
    const { key } = await createVault("1234", "9999", 1_000);
    await flushOutbox(key, [credential]);
    expect(raise).not.toHaveBeenCalled();
  });

  it("uses one code name only: the ward of the latest report", async () => {
    vi.stubEnv("NEXT_PUBLIC_API_MOCKS", "all");
    const key = await queueOne(otherWard.wardId);
    await raiseAlert(key, [credential, otherWard]);
    await flushOutbox(key, [credential, otherWard], true);
    expect(raise.mock.calls.map(([body]) => body.credential)).toEqual([otherWard]);
  });

  it("waits while offline or the server is down, then goes out with the time it was typed", async () => {
    const { key } = await createVault("1234", "9999", 1_000);
    const before = new Date().toISOString();
    await raiseAlert(key, [credential]);
    const after = new Date().toISOString();
    raise.mockRejectedValueOnce(new ApiRequestError("network", "offline"));
    raise.mockRejectedValueOnce(
      new ApiRequestError("api", "down", { code: "internal", status: 500 }),
    );
    await flushOutbox(key, [credential], true);
    await flushOutbox(key, [credential], true);
    // Later, with the normal PIN and signal back.
    await flushOutbox((await unlockVault("1234"))!.key, [credential]);
    await flushOutbox(key, [credential]);
    expect(raise).toHaveBeenCalledTimes(3);
    const { openedAt } = raise.mock.calls[2]![0];
    expect(openedAt >= before && openedAt <= after).toBe(true);
  });

  it("gives up only when the server refuses the credential", async () => {
    const { key } = await createVault("1234", "9999", 1_000);
    await raiseAlert(key, [credential]);
    raise.mockRejectedValueOnce(
      new ApiRequestError("api", "no", { code: "verification_failed", status: 422 }),
    );
    await flushOutbox(key, [credential], true);
    await flushOutbox(key, [credential], true);
    expect(raise).toHaveBeenCalledTimes(1);
  });

  it("does not wait behind a slow upload", async () => {
    vi.stubEnv("NEXT_PUBLIC_API_MOCKS", "all");
    const key = await queueOne();
    let release = () => {};
    const slow = vi.spyOn(api.uploads, "create").mockImplementation(
      () =>
        new Promise((_, reject) => {
          release = () => reject(new ApiRequestError("network", "offline"));
        }),
    );
    const normal = flushOutbox(key, [credential]);
    await vi.waitFor(() => expect(slow).toHaveBeenCalled());
    await raiseAlert(key, [credential]);
    const decoy = flushOutbox(key, [credential], true);
    await vi.waitFor(() => expect(raise).toHaveBeenCalledTimes(1));
    release();
    await Promise.all([normal, decoy]);
    slow.mockRestore();
  });
});
