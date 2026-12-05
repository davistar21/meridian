import { beforeAll, describe, expect, it } from "vitest";
import { RegisterObserverRequest } from "../contracts/accreditation";
import { b64urlDecode, b64urlEncode } from "./encoding";
import {
  type CustodianPublicKey,
  decryptShare,
  generateCustodianKey,
  sealIdentity,
  unsealIdentity,
} from "./escrow";

const identity = { name: "Ada Synthetic", nin: "00000000000", phone: "+2340000000000" };

let custodians: CustodianPublicKey[];
let privateKeys: Record<string, Uint8Array>;
beforeAll(async () => {
  const keys = await Promise.all([
    generateCustodianKey(),
    generateCustodianKey(),
    generateCustodianKey(),
  ]);
  custodians = (["A", "B", "C"] as const).map((custodian, i) => ({
    custodian,
    custodianKeyId: `ck_${custodian}`,
    publicKeySpki: keys[i]!.publicKeySpki,
  }));
  privateKeys = {
    A: keys[0]!.privateKeyPkcs8,
    B: keys[1]!.privateKeyPkcs8,
    C: keys[2]!.privateKeyPkcs8,
  };
}, 120_000);

async function openShares(sealed: Awaited<ReturnType<typeof sealIdentity>>, who: string[]) {
  return Promise.all(
    who.map((c) => {
      const share = sealed.shares.find((s) => s.custodian === c);
      return decryptShare(privateKeys[c]!, share!.encryptedShare);
    }),
  );
}

describe("identity escrow", () => {
  it("produces a valid RegisterObserverRequest that contains no plaintext", async () => {
    const sealed = await sealIdentity(identity, custodians);
    expect(RegisterObserverRequest.safeParse({ escrow: sealed }).success).toBe(true);
    expect(JSON.stringify(sealed)).not.toContain("Ada");
  });

  it("opens with any two of the three custodians", async () => {
    const sealed = await sealIdentity(identity, custodians);
    for (const pair of [
      ["A", "B"],
      ["A", "C"],
      ["B", "C"],
    ]) {
      expect(await unsealIdentity(sealed, await openShares(sealed, pair))).toEqual(identity);
    }
  });

  it("does not open with one custodian, or the same share twice", async () => {
    const sealed = await sealIdentity(identity, custodians);
    const [a] = await openShares(sealed, ["A"]);
    await expect(unsealIdentity(sealed, [a!])).rejects.toThrow();
    await expect(unsealIdentity(sealed, [a!, a!])).rejects.toThrow();
  });

  it("a custodian cannot open another custodian's share", async () => {
    const sealed = await sealIdentity(identity, custodians);
    const bShare = sealed.shares.find((s) => s.custodian === "B")!;
    await expect(decryptShare(privateKeys.A!, bShare.encryptedShare)).rejects.toThrow();
  });

  it("fails if one byte of the ciphertext is flipped", async () => {
    const sealed = await sealIdentity(identity, custodians);
    const bytes = b64urlDecode(sealed.ciphertext);
    bytes[0] = (bytes[0] ?? 0) ^ 0x01;
    const tampered = { ...sealed, ciphertext: b64urlEncode(bytes) };
    await expect(unsealIdentity(tampered, await openShares(sealed, ["A", "B"]))).rejects.toThrow(
      /wrong shares or tampered/,
    );
  });

  it("shares from a different sealing don't open this one", async () => {
    const one = await sealIdentity(identity, custodians);
    const two = await sealIdentity(identity, custodians);
    const [a] = await openShares(one, ["A"]);
    const [b] = await openShares(two, ["B"]);
    await expect(unsealIdentity(one, [a!, b!])).rejects.toThrow();
  });

  it("requires exactly custodians A, B and C", async () => {
    await expect(sealIdentity(identity, custodians.slice(0, 2))).rejects.toThrow();
    await expect(
      sealIdentity(identity, [custodians[0]!, custodians[0]!, custodians[1]!]),
    ).rejects.toThrow();
  });
});
