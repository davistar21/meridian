import { describe, expect, it } from "vitest";
import {
  b64urlDecode,
  b64urlEncode,
  bytesEqual,
  concatBytes,
  hexDecode,
  hexEncode,
  utf8,
  utf8Decode,
} from "./encoding";

describe("encoding", () => {
  it("base64url matches RFC 4648 test vectors, unpadded and URL-safe", () => {
    const vectors: [string, string][] = [
      ["", ""],
      ["f", "Zg"],
      ["fo", "Zm8"],
      ["foo", "Zm9v"],
      ["foob", "Zm9vYg"],
      ["fooba", "Zm9vYmE"],
      ["foobar", "Zm9vYmFy"],
    ];
    for (const [plain, encoded] of vectors) {
      expect(b64urlEncode(utf8(plain))).toBe(encoded);
      expect(utf8Decode(b64urlDecode(encoded))).toBe(plain);
    }
    expect(b64urlEncode(new Uint8Array([0xfb, 0xff]))).toBe("-_8");
  });

  it("round-trips every byte value", () => {
    const all = Uint8Array.from({ length: 256 }, (_, i) => i);
    expect(b64urlDecode(b64urlEncode(all))).toEqual(all);
    expect(hexDecode(hexEncode(all))).toEqual(all);
  });

  it("rejects malformed input", () => {
    expect(() => b64urlDecode("ab+c")).toThrow();
    expect(() => b64urlDecode("ab==")).toThrow();
    expect(() => hexDecode("abc")).toThrow();
    expect(() => hexDecode("zz")).toThrow();
  });

  it("hex is lowercase", () => {
    expect(hexEncode(new Uint8Array([0, 15, 171, 255]))).toBe("000fabff");
  });

  it("concatenates and compares", () => {
    const joined = concatBytes(new Uint8Array([1]), new Uint8Array([2, 3]));
    expect(joined).toEqual(new Uint8Array([1, 2, 3]));
    expect(bytesEqual(joined, new Uint8Array([1, 2, 3]))).toBe(true);
    expect(bytesEqual(joined, new Uint8Array([1, 2, 4]))).toBe(false);
    expect(bytesEqual(joined, new Uint8Array([1, 2]))).toBe(false);
  });
});
