import type { ReportStatus } from "@meridian/core";

/**
 * One report's contribution to an incident's witness/collusion counts. The
 * pseudonym is already hashed by ingest; the device thumbprint is the stable
 * key Noah stores with each report.
 */
export interface IncidentReportIdentity {
  status: ReportStatus;
  pseudonymHash: string;
  deviceThumbprint: string;
  duress: boolean;
}

export interface IncidentCounts {
  witnessCount: number;
  multiWitness: boolean;
  collusionFlag: boolean;
  duress: boolean;
  reportCount: number;
}

export const isCounted = (report: Pick<IncidentReportIdentity, "status">) =>
  report.status !== "rejected";

/**
 * Witness count is distinct pseudonyms, not report count: one observer can
 * send several reports. Collusion is one device thumbprint appearing under at
 * least two different pseudonyms in the same incident. Rejected reports (the
 * media isn't what the phone signed) stay listed but never count.
 */
export function incidentCounts(all: readonly IncidentReportIdentity[]): IncidentCounts {
  const reports = all.filter(isCounted);
  const pseudonyms = new Set<string>();
  const pseudonymsByDevice = new Map<string, Set<string>>();

  for (const report of reports) {
    pseudonyms.add(report.pseudonymHash);
    const seen = pseudonymsByDevice.get(report.deviceThumbprint) ?? new Set<string>();
    seen.add(report.pseudonymHash);
    pseudonymsByDevice.set(report.deviceThumbprint, seen);
  }

  const witnessCount = pseudonyms.size;
  return {
    witnessCount,
    multiWitness: witnessCount >= 3,
    collusionFlag: [...pseudonymsByDevice.values()].some((seen) => seen.size >= 2),
    duress: reports.some((report) => report.duress),
    reportCount: reports.length,
  };
}
