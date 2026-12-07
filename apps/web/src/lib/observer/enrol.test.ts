import { PseudonymCredential, b64urlDecode, verifyPseudonym } from "@meridian/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "@/lib/api/endpoints";
import { enrol, enrolmentPayload, parseEnrolment } from "./enrol";

afterEach(() => vi.unstubAllEnvs());

describe("enrolment ticket", () => {
  it("round-trips the QR payload and accepts the typed form", () => {
    const ticket = { code: "K7Q4-MXD2-9ABC", issuerKeyId: "ik-demo-ward3-2027-01-16" };
    expect(parseEnrolment(enrolmentPayload(ticket))).toEqual(ticket);
    expect(parseEnrolment("  K7Q4-MXD2-9ABC   ik-demo-ward3-2027-01-16 ")).toEqual(ticket);
    expect(parseEnrolment("hello")).toBeNull();
    expect(parseEnrolment("meridian-enrol:v1:onlycode")).toBeNull();
  });
});

describe("enrol", () => {
  it("gets a blind-signed credential that verifies against the issuer key", async () => {
    vi.stubEnv("NEXT_PUBLIC_API_MOCKS", "noah");
    const credential = PseudonymCredential.parse(
      await enrol({ code: "K7Q4-MXD2-9ABC", issuerKeyId: "ik-demo-ward3-2027-01-16" }),
    );
    const key = (await api.pseudonyms.issuerKey(credential.issuerKeyId)).data;
    expect(
      await verifyPseudonym(
        b64urlDecode(key.publicKeySpki),
        b64urlDecode(credential.pseudonym),
        b64urlDecode(credential.signature),
      ),
    ).toBe(true);
  }, 30_000);
});
