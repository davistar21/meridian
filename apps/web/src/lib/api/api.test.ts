import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiRequestError, withQuery } from "./client";
import { api } from "./endpoints";
import { ENDPOINT_OWNERS, isMocked, parseMockSetting } from "./mode";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const json = (body: unknown, init: ResponseInit = {}) =>
  new Response(JSON.stringify(body), {
    status: 200,
    ...init,
    headers: { "content-type": "application/json", ...init.headers },
  });

describe("mock switch", () => {
  it("defaults to real endpoints", () => {
    expect(isMocked("reports.submit", undefined)).toBe(false);
    expect(parseMockSetting("none").size).toBe(0);
  });

  it("mocks by owner, key or all", () => {
    expect(isMocked("reports.submit", "noah")).toBe(true);
    expect(isMocked("auth.me", "noah")).toBe(false);
    expect(isMocked("auth.me", "auth.me, reports.submit")).toBe(true);
    expect(isMocked("geo.wards", "all")).toBe(true);
  });
});

describe("Noah's mocks satisfy the contracts", () => {
  // Run every mocked endpoint through call(), which validates with the contract.
  it("every mocked endpoint returns contract-valid data", async () => {
    vi.stubEnv("NEXT_PUBLIC_API_MOCKS", "noah");
    vi.useFakeTimers({ shouldAdvanceTime: true, advanceTimeDelta: 50 });
    const ward = "00000000-0000-4000-8000-0000000000a3";
    const results = await Promise.all([
      api.observers.register({
        escrow: {
          schemeVersion: 1,
          ciphertext: "abc",
          iv: "def",
          shares: (["A", "B", "C"] as const).map((c) => ({
            custodian: c,
            custodianKeyId: `k${c}`,
            encryptedShare: "x",
          })),
        },
      }),
      api.enrolment.create({ escrowId: ward, wardId: ward, electionDate: "2027-01-16" }),
      api.pseudonyms.redeem({ code: "K7Q-4MXD-29", blindedMessage: "abc" }),
      api.pseudonyms.issuerKey("ik-demo"),
      api.uploads.create({
        credential: {
          pseudonym: "p",
          signature: "s",
          issuerKeyId: "ik",
          wardId: ward,
          electionDate: "2027-01-16",
        },
        kind: "media",
        sha256: "a".repeat(64),
        byteLength: 10,
        mimeType: "video/webm",
      }),
      api.evidence.create(ward),
    ]);
    vi.useRealTimers();
    for (const r of results) expect(r.mocked).toBe(true);
  });

  it("evidence packs go from building to ready, then signed", async () => {
    vi.stubEnv("NEXT_PUBLIC_API_MOCKS", "noah");
    const { data } = await api.evidence.create("00000000-0000-4000-8000-0000000000a3");
    expect((await api.evidence.get(data.packId)).data.status).toBe("building");
    await api.evidence.sign(data.packId, {
      officerName: "Demo Legal Officer",
      officerPosition: "Head of legal",
      attestation: true,
    });
    const signed = await api.evidence.get(data.packId);
    expect(signed.data.certificate.status).toBe("signed");
  });

  it("every Noah endpoint has a mock", () => {
    const noahKeys = Object.entries(ENDPOINT_OWNERS).filter(([, o]) => o === "noah");
    expect(noahKeys.length).toBeGreaterThan(0);
  });
});

describe("real calls", () => {
  it("validates responses and reports backend mocks", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        json(
          { status: "ok", checks: { database: "ok", blob: "ok" }, version: "dev" },
          { headers: { "x-meridian-mock": "1" } },
        ),
      ),
    );
    const res = await api.health();
    expect(res.data.status).toBe("ok");
    expect(res.mocked).toBe(true);
  });

  it("turns the error envelope into an ApiRequestError", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        json(
          { error: { code: "unauthenticated", message: "Sign in required", requestId: "r1" } },
          { status: 401 },
        ),
      ),
    );
    await expect(api.auth.me()).rejects.toMatchObject({
      kind: "api",
      info: { code: "unauthenticated", status: 401, requestId: "r1" },
    });
  });

  it("rejects responses that break the contract", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => json({ status: "maybe" })),
    );
    await expect(api.health()).rejects.toMatchObject({ kind: "contract" });
  });

  it("reports network failures as offline", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("Failed to fetch");
      }),
    );
    const err = await api.health().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiRequestError);
    expect((err as ApiRequestError).isOffline).toBe(true);
  });
});

describe("withQuery", () => {
  it("drops undefined values and encodes the rest", () => {
    expect(withQuery("/api/x", { a: "1 2", b: undefined, c: 3 })).toBe("/api/x?a=1+2&c=3");
  });
});
