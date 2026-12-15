import { PollingUnitImportRow } from "@meridian/core";
import { parseCsv } from "@/lib/accreditation/roster";

/** Accepted spellings for each column, after lower-casing and turning spaces into _. */
const ALIASES: Record<keyof PollingUnitImportRow, readonly string[]> = {
  code: ["pu_code", "code", "polling_unit_code", "delimitation", "delimitation_code"],
  name: ["pu_name", "name", "polling_unit", "polling_unit_name"],
  wardName: ["ward", "ward_name"],
  lgaName: ["lga", "lga_name", "local_government"],
  stateName: ["state", "state_name"],
  lat: ["lat", "latitude"],
  lng: ["lng", "lon", "long", "longitude"],
};

export const TEMPLATE_HEADER = ["pu_code", "pu_name", "ward", "lga", "state", "lat", "lng"];

export const MAX_FILE_ROWS = 200_000;

export interface Problem {
  line: number;
  reason: "code" | "coordinates" | "missing";
}

export type ParsedUnits =
  | { kind: "ok"; rows: PollingUnitImportRow[]; problems: Problem[] }
  | { kind: "error"; error: "empty" | "columns" | "too_many"; missing?: string[] };

const normalise = (h: string) =>
  h
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");

/** INEC codes are sometimes written with slashes or without zero padding. */
function normaliseCode(raw: string): string {
  const bits = raw.trim().split(/[-/.\s]+/);
  if (bits.length !== 4 || bits.some((b) => !/^\d+$/.test(b))) return raw.trim();
  const [s, l, w, p] = bits as [string, string, string, string];
  return `${s.padStart(2, "0")}-${l.padStart(2, "0")}-${w.padStart(2, "0")}-${p.padStart(3, "0")}`;
}

export function readPollingUnits(text: string): ParsedUnits {
  const [head, ...body] = parseCsv(text);
  if (!head || body.length === 0) return { kind: "error", error: "empty" };
  if (body.length > MAX_FILE_ROWS) return { kind: "error", error: "too_many" };
  const headers = head.map(normalise);
  const index = {} as Record<keyof PollingUnitImportRow, number>;
  const missing: string[] = [];
  for (const [field, names] of Object.entries(ALIASES) as [
    keyof PollingUnitImportRow,
    readonly string[],
  ][]) {
    const i = headers.findIndex((h) => names.includes(h));
    if (i === -1) missing.push(names[0] ?? field);
    index[field] = i;
  }
  if (missing.length > 0) return { kind: "error", error: "columns", missing };

  const rows: PollingUnitImportRow[] = [];
  const problems: Problem[] = [];
  body.forEach((cells, n) => {
    const cell = (f: keyof PollingUnitImportRow) => (cells[index[f]] ?? "").trim();
    const candidate = {
      code: normaliseCode(cell("code")),
      name: cell("name"),
      wardName: cell("wardName"),
      lgaName: cell("lgaName"),
      stateName: cell("stateName"),
      lat: cell("lat") === "" ? NaN : Number(cell("lat")),
      lng: cell("lng") === "" ? NaN : Number(cell("lng")),
    };
    const parsed = PollingUnitImportRow.safeParse(candidate);
    if (parsed.success) {
      rows.push(parsed.data);
      return;
    }
    const fields = new Set(parsed.error.issues.map((i) => i.path[0]));
    problems.push({
      line: n + 2,
      reason: fields.has("code")
        ? "code"
        : fields.has("lat") || fields.has("lng")
          ? "coordinates"
          : "missing",
    });
  });
  return { kind: "ok", rows, problems };
}
