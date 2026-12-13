/**
 * Roster files (ADR-004). The organisation's own CSV is read in the officer's
 * browser; each row is sealed there, and the file comes back with an
 * `escrow_record` column. Meridian never stores the names, so the link from a
 * person to their escrow record lives only in the organisation's copy.
 */

export const ROSTER_COLUMNS = ["full_name", "phone", "organisation"] as const;
export const ESCROW_COLUMN = "escrow_record";
export const MAX_ROSTER_ROWS = 5000;

export interface RosterRow {
  /** 1-based line in the file, for messages. */
  line: number;
  fullName: string;
  phone: string;
  organisation: string;
  escrowRecord: string | null;
  /** Every column as read, so the file can be written back unchanged. */
  cells: Record<string, string>;
}

export interface Roster {
  /** Column keys, normalised (lower case, underscores). */
  headers: string[];
  /** The headers exactly as the organisation wrote them, for writing the file back. */
  rawHeaders: string[];
  rows: RosterRow[];
  /** Rows missing a name or phone, by line. */
  incomplete: number[];
}

export type RosterError = "empty" | "columns" | "too_many";

/** RFC 4180 CSV: quoted fields, doubled quotes, CRLF or LF. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const src = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((cell) => cell.trim() !== ""));
}

const csvCell = (v: string) => (/[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

export function toCsv(rows: string[][]): string {
  return rows.map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

const normaliseHeader = (h: string) =>
  h
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");

export function readRoster(text: string): Roster | RosterError {
  const [head, ...body] = parseCsv(text);
  if (!head || body.length === 0) return "empty";
  if (body.length > MAX_ROSTER_ROWS) return "too_many";
  const headers = head.map(normaliseHeader);
  if (!ROSTER_COLUMNS.slice(0, 2).every((c) => headers.includes(c))) return "columns";

  const rows: RosterRow[] = [];
  const incomplete: number[] = [];
  body.forEach((cells, i) => {
    const record = Object.fromEntries(headers.map((h, j) => [h, (cells[j] ?? "").trim()]));
    const row: RosterRow = {
      line: i + 2,
      fullName: record.full_name ?? "",
      phone: record.phone ?? "",
      organisation: record.organisation ?? "",
      escrowRecord: record[ESCROW_COLUMN] || null,
      cells: record,
    };
    if (!row.fullName || !row.phone) incomplete.push(row.line);
    rows.push(row);
  });
  return { headers, rawHeaders: head.map((h) => h.trim()), rows, incomplete };
}

/** The organisation's file with each row's escrow record added (or updated). */
export function withEscrowRecords(roster: Roster, escrowByLine: Map<number, string>): string {
  const has = roster.headers.includes(ESCROW_COLUMN);
  const headers = has ? roster.headers : [...roster.headers, ESCROW_COLUMN];
  return toCsv([
    has ? roster.rawHeaders : [...roster.rawHeaders, ESCROW_COLUMN],
    ...roster.rows.map((r) =>
      headers.map((h) =>
        h === ESCROW_COLUMN
          ? (escrowByLine.get(r.line) ?? r.escrowRecord ?? "")
          : (r.cells[h] ?? ""),
      ),
    ),
  ]);
}
