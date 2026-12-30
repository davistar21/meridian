import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { exportPublicJwk, jwkThumbprint } from "@meridian/core";
import { beforeEach, describe, expect, it } from "vitest";
import { idb, KV, resetIdbForTests } from "./idb";
import {
  createVault,
  deviceKey,
  hasVault,
  loadCredential,
  openJson,
  saveCredential,
  sealJson,
  unlockVault,
  wipeVault,
} from "./vault";

const FAST = 1_000; // PBKDF2 iterations for tests only

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  resetIdbForTests();
});

const credential = {
  pseudonym: "cHNldWRvbnlt",
  signature: "c2ln",
  issuerKeyId: "ik-1",
  wardId: "00000000-0000-4000-8000-0000000000a3",
  electionDate: "2027-01-16",
};

describe("observer vault", () => {
  it("opens with either PIN and says which one", async () => {
    expect(await hasVault()).toBe(false);
    await createVault("1234", "9999", FAST);
    expect(await hasVault()).toBe(true);
    expect((await unlockVault("1234"))?.duress).toBe(false);
    expect((await unlockVault("9999"))?.duress).toBe(true);
    expect(await unlockVault("0000")).toBeNull();
  });

  it("refuses equal or malformed PINs", async () => {
    await expect(createVault("1234", "1234", FAST)).rejects.toThrow(/differ/);
    await expect(createVault("12", "9999", FAST)).rejects.toThrow(/4 to 8/);
  });

  it("encrypts the credential so both PINs read it and the key can't be exported", async () => {
    const a = await createVault("1234", "9999", FAST);
    await saveCredential(a.key, credential);
    const b = await unlockVault("9999");
    expect(await loadCredential(b!.key)).toEqual(credential);
    await expect(crypto.subtle.exportKey("raw", b!.key)).rejects.toThrow();
  });

  describe("signing keys", () => {
    const thumbprint = async (key: CryptoKey, issuerKeyId: string) =>
      jwkThumbprint(await exportPublicJwk((await deviceKey(key, issuerKeyId)).publicKey));

    it("can't be extracted", async () => {
      const { key } = await createVault("1234", "9999", FAST);
      expect((await deviceKey(key, "ik-1")).privateKey.extractable).toBe(false);
    });

    it("differ for every ward and day, so reports can't be linked across them", async () => {
      const { key } = await createVault("1234", "9999", FAST);
      const all = [
        await thumbprint(key, "ward-a-day-1"),
        await thumbprint(key, "ward-b-day-1"),
        await thumbprint(key, "ward-a-day-2"),
      ];
      expect(new Set(all).size).toBe(3);
    });

    it("stay the same within a ward and day, so one phone can't pose as two witnesses", async () => {
      const { key } = await createVault("1234", "9999", FAST);
      const first = await thumbprint(key, "ik-1");
      await thumbprint(key, "ik-2");
      const later = await unlockVault("1234");
      expect(await thumbprint(later!.key, "ik-1")).toBe(first);
    });

    it("drop the single key older installs used for everything", async () => {
      const { key } = await createVault("1234", "9999", FAST);
      await idb.put(KV, { old: true }, "deviceKey");
      await deviceKey(key, "ik-1");
      expect(await idb.get(KV, "deviceKey")).toBeUndefined();
    });

    it("leave no readable trace of which wards they are for", async () => {
      const { key } = await createVault("1234", "9999", FAST);
      await deviceKey(key, "ik-secret-ward");
      expect(JSON.stringify(await idb.get(KV, "deviceKeys"))).not.toContain("ik-secret-ward");
    });
  });

  it("can't be read with a different key", async () => {
    const a = await createVault("1234", "9999", FAST);
    const sealed = await sealJson(a.key, { secret: 1 });
    const other = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, [
      "encrypt",
      "decrypt",
    ]);
    await expect(openJson(other, sealed)).rejects.toThrow();
  });

  it("wipes everything", async () => {
    await createVault("1234", "9999", FAST);
    await wipeVault();
    expect(await hasVault()).toBe(false);
  });
});
