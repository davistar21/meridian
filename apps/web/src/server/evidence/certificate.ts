import "server-only";
import PDFDocument from "pdfkit";
import { CERTIFICATE_TEXT } from "./certificate-text";

export interface CertificateFile {
  path: string;
  sha256: string;
  byteLength: number;
}

export interface CertificateInput {
  packId: string;
  incidentId: string;
  generatedAt: Date;
  files: readonly CertificateFile[];
}

function fill(text: string, input: CertificateInput): string {
  return text
    .replaceAll("{packId}", input.packId)
    .replaceAll("{incidentId}", input.incidentId)
    .replaceAll("{generatedAt}", input.generatedAt.toISOString());
}

/** Render the draft certificate as a PDF with blank lines for a hand signature. */
export async function renderCertificate(input: CertificateInput): Promise<Uint8Array> {
  const doc = new PDFDocument({ size: "A4", margin: 56, info: { Title: CERTIFICATE_TEXT.title } });
  const parts: Buffer[] = [];
  doc.on("data", (part: Buffer) => parts.push(part));
  const done = new Promise<void>((resolve, reject) => {
    doc.on("end", resolve);
    doc.on("error", reject);
  });

  doc.font("Helvetica-Bold").fontSize(10).fillColor("#b00020").text(CERTIFICATE_TEXT.banner, {
    align: "center",
  });
  doc.moveDown().fillColor("black").fontSize(14).text(CERTIFICATE_TEXT.title, { align: "center" });
  doc.moveDown().font("Helvetica").fontSize(10.5).text(fill(CERTIFICATE_TEXT.intro, input));
  CERTIFICATE_TEXT.statements.forEach((statement, i) => {
    doc.moveDown(0.6).text(`${i + 1}. ${fill(statement, input)}`);
  });

  doc.moveDown().font("Helvetica-Bold").text("Records");
  doc.font("Courier").fontSize(8);
  for (const file of input.files) {
    doc
      .moveDown(0.3)
      .text(`${file.path} (${file.byteLength} bytes)`)
      .text(`SHA-256 ${file.sha256}`);
  }

  doc.moveDown().font("Helvetica").fontSize(10.5).text(CERTIFICATE_TEXT.closing);
  for (const line of CERTIFICATE_TEXT.signatureLines) {
    doc.moveDown(1.2).text(`${line} ________________________________________`);
  }

  doc.end();
  await done;
  return Buffer.concat(parts);
}
