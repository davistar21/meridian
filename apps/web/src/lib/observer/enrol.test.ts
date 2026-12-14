import { PseudonymCredential, b64urlDecode, verifyPseudonym } from "@meridian/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "@/lib/api/endpoints";
import {
  enrol,
  enrolmentPayload,
  parseEnrolment,
  parseScan,
  sessionPayload,
  typedTickets,
} from "./enrol";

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

describe("scanned or typed codes", () => {
  const two = [
    { code: "K7Q4-MXD2-9ABC", issuerKeyId: "ik_ward-a" },
    { code: "P3RT-88QZ-0WXY", issuerKeyId: "ik_ward-b" },
  ];

  it("carries several wards in one code, scanned or typed", () => {
    expect(parseScan(enrolmentPayload(two))).toEqual({ kind: "tickets", tickets: two });
    expect(parseScan(typedTickets(two))).toEqual({ kind: "tickets", tickets: two });
    expect(parseScan(`${typedTickets(two)} extra`)).toBeNull();
  });

  it("refuses more than 12 wards", () => {
    const many = Array.from({ length: 13 }, (_, i) => ({
      code: `K7Q4-MXD2-${String(i).padStart(4, "0")}`,
      issuerKeyId: `ik_ward-${i}`,
    }));
    expect(parseScan(enrolmentPayload(many))).toBeNull();
  });

  it("reads a group session's screen, scanned or typed", () => {
    const session = { kind: "session", handle: "MKS3Q7RD", code: "7KD-Q2M" };
    expect(parseScan(sessionPayload("MKS3Q7RD", "7KD-Q2M"))).toEqual(session);
    expect(parseScan(" MKS3Q7RD  7KD-Q2M ")).toEqual(session);
    expect(parseScan("meridian-join:v1:MKS3Q7RD")).toBeNull();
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
