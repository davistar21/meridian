import type { PackReport } from "./verify";

/** The report as plain text for a terminal or a printout. */
export function formatReport(report: PackReport): string {
  const lines: string[] = ["Meridian evidence pack check", ""];
  if (report.packId) lines.push(`Pack:      ${report.packId}`);
  if (report.incidentId) lines.push(`Incident:  ${report.incidentId}`);
  lines.push(
    `Zip SHA-256: ${report.zipSha256}`,
    "  (compare with the pack's entry in the custody log)",
    "",
  );

  for (const check of report.checks) {
    lines.push(`${check.ok ? "PASS" : "FAIL"}  ${check.subject}: ${check.detail}`);
  }

  if (report.issuerKeys.length > 0) {
    lines.push("", "Stamps (issuer keys) used:");
    for (const key of report.issuerKeys) {
      const status =
        key.onOfficialList === null
          ? "compare with official list"
          : key.onOfficialList
            ? "on official list"
            : "NOT on official list";
      lines.push(`  ${key.serial}  ward ${key.wardId}, ${key.electionDate}  (${status})`);
    }
  }

  if (report.notes.length > 0) {
    lines.push("", "Notes:");
    for (const note of report.notes) lines.push(`  - ${note}`);
  }

  lines.push("", report.ok ? "RESULT: PASSED" : "RESULT: FAILED", "");
  return lines.join("\n");
}
