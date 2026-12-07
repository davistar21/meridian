import { b64urlDecode, b64urlEncode } from "@meridian/core";
import { describe, expect, it } from "vitest";
import { openPrivateKey, sealPrivateKey } from "./key-vault";

const key = crypto.getRandomValues(new Uint8Array(32));
const secret = new TextEncoder().encode("pkcs8 bytes");

describe("issuer key vault", () => {
  it("round-trips and never stores the plaintext", async () => {
    const sealed = await sealPrivateKey(key, "ik_1", secret);
    expect(b64urlDecode(sealed.ciphertext)).not.toEqual(secret);
    expect(await openPrivateKey(key, "ik_1", sealed)).toEqual(secret);
  });

  it("refuses the wrong vault key, another row's ID, or a flipped byte", async () => {
    const sealed = await sealPrivateKey(key, "ik_1", secret);
    const otherKey = crypto.getRandomValues(new Uint8Array(32));
    await expect(openPrivateKey(otherKey, "ik_1", sealed)).rejects.toThrow();
    await expect(openPrivateKey(key, "ik_2", sealed)).rejects.toThrow();
    const bytes = b64urlDecode(sealed.ciphertext);
    bytes[0] = (bytes[0] ?? 0) ^ 1;
    await expect(
      openPrivateKey(key, "ik_1", { ...sealed, ciphertext: b64urlEncode(bytes) }),
    ).rejects.toThrow();
  });

  it("rejects a vault key that isn't 32 bytes", async () => {
    await expect(sealPrivateKey(new Uint8Array(16), "ik_1", secret)).rejects.toThrow();
  });
});
