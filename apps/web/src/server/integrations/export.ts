import "server-only";
import type { IncidentSummary, ListIncidentsQuery } from "@meridian/core";
import { inArray } from "drizzle-orm";
import type { Session } from "../auth/session";
import type { Db } from "../db/connect";
import { wards } from "../db/schema";
import { listIncidents } from "../incidents/service";

export const EXPORT_FORMATS = ["csv", "geojson"] as const;
export type ExportFormat = (typeof EXPORT_FORMATS)[number];

/** Same cap as one queue read: an export is one election day, not the archive. */
const PAGE = 100;
const MAX_PAGES = 10;

/**
 * Every incident the caller may see under the queue's filters. It goes through
 * listIncidents, so the export obeys the same rules as the screen: legal sees
 * only what was sent to legal, and only vetted analysts and legal get exact
 * points (each such view is written to the custody log).
 */
export async function collectIncidents(
  db: Db,
  query: Omit<ListIncidentsQuery, "cursor" | "limit">,
  session: Session,
): Promise<IncidentSummary[]> {
  const all: IncidentSummary[] = [];
  let cursor: string | undefined;
  for (let i = 0; i < MAX_PAGES; i++) {
    const page = await listIncidents(db, { ...query, cursor, limit: PAGE }, session);
    all.push(...page.items);
    if (!page.nextCursor) break;
    cursor = page.nextCursor;
  }
  return all;
}

export interface ExportRow {
  id: string;
  type: string;
  review: string;
  escalated_to: string;
  ward_id: string;
  ward_name: string;
  place_code: string;
  place_name: string;
  precision: "exact" | "ward";
  lat: number;
  lng: number;
  accuracy_m: number | null;
  witnesses: number;
  reports: number;
  multi_witness: boolean;
  collusion_flag: boolean;
  duress: boolean;
  first_report_at: string;
  last_report_at: string;
}

export const EXPORT_COLUMNS: readonly (keyof ExportRow)[] = [
  "id",
  "type",
  "review",
  "escalated_to",
  "ward_id",
  "ward_name",
  "place_code",
  "place_name",
  "precision",
  "lat",
  "lng",
  "accuracy_m",
  "witnesses",
  "reports",
  "multi_witness",
  "collusion_flag",
  "duress",
  "first_report_at",
  "last_report_at",
];

export async function toExportRows(
  db: Db,
  items: readonly IncidentSummary[],
): Promise<ExportRow[]> {
  const wardIds = [...new Set(items.map((i) => i.wardId))];
  const names = new Map(
    wardIds.length === 0
      ? []
      : (
          await db
            .select({ id: wards.id, name: wards.name })
            .from(wards)
            .where(inArray(wards.id, wardIds))
        ).map((w) => [w.id, w.name]),
  );
  return items.map((i) => {
    const loc = i.location;
    const point = loc.precision === "exact" ? loc.point : loc.centroid;
    return {
      id: i.id,
      type: i.type,
      review: i.latestReview?.outcome ?? "needs_review",
      escalated_to: i.latestReview?.escalatedTo ?? "",
      ward_id: i.wardId,
      ward_name: names.get(i.wardId) ?? "",
      place_code: i.place?.code ?? "",
      place_name: i.place?.name ?? "",
      precision: loc.precision,
      lat: point.lat,
      lng: point.lng,
      accuracy_m: loc.precision === "exact" ? loc.accuracyM : null,
      witnesses: i.witnessCount,
      reports: i.reportCount,
      multi_witness: i.multiWitness,
      collusion_flag: i.collusionFlag,
      duress: i.duress,
      first_report_at: i.firstReportAt,
      last_report_at: i.lastReportAt,
    };
  });
}

/**
 * A spreadsheet runs a cell that starts with = + - @ (or a tab/CR) as a
 * formula. Text we didn't write (place and ward names) gets a leading
 * apostrophe; numbers and timestamps are ours and stay as they are.
 */
const guard = (v: string) => (/^[=+\-@\t\r]/.test(v) ? `'${v}` : v);
const quote = (v: string) => (/[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
const TEXT_COLUMNS = new Set<keyof ExportRow>(["escalated_to", "ward_name", "place_name"]);

export function rowsToCsv(rows: readonly ExportRow[]): string {
  const lines = [EXPORT_COLUMNS.join(",")];
  for (const row of rows) {
    lines.push(
      EXPORT_COLUMNS.map((c) => {
        const v = row[c];
        const s = v === null ? "" : String(v);
        return quote(TEXT_COLUMNS.has(c) ? guard(s) : s);
      }).join(","),
    );
  }
  return lines.join("\r\n") + "\r\n";
}

/** RFC 7946: [lng, lat]; a ward-precision point is the ward centroid, and says so. */
export function rowsToGeoJson(rows: readonly ExportRow[]) {
  return {
    type: "FeatureCollection" as const,
    features: rows.map(({ lat, lng, ...properties }) => ({
      type: "Feature" as const,
      id: properties.id,
      geometry: { type: "Point" as const, coordinates: [lng, lat] },
      properties,
    })),
  };
}
