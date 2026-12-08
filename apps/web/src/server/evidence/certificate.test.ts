import { describe, expect, it } from "vitest";
import { renderCertificate } from "./certificate";

describe("renderCertificate", () => {
  it("produces a PDF", async () => {
    const pdf = await renderCertificate({
      packId: "11111111-1111-4111-8111-111111111111",
      incidentId: "22222222-2222-4222-8222-222222222222",
      generatedAt: new Date("2027-01-16T12:00:00Z"),
      files: [{ path: "reports/a/media.webm", sha256: "ab".repeat(32), byteLength: 42 }],
    });
    expect(Buffer.from(pdf.subarray(0, 5)).toString()).toBe("%PDF-");
    expect(pdf.length).toBeGreaterThan(1000);
  });
});
