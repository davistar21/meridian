import type { IncidentSummary } from "@meridian/core";

export type Severity = "duress" | "review" | "reviewed";

export interface PlaceGroup {
  key: string;
  name: string | null;
  lat: number;
  lng: number;
  incidents: IncidentSummary[];
  witnesses: number;
  severity: Severity;
}

const rank: Record<Severity, number> = { duress: 2, review: 1, reviewed: 0 };

function severityOf(i: IncidentSummary): Severity {
  if (i.duress) return "duress";
  return !i.latestReview || (i.reportsSinceReview ?? 0) > 0 ? "review" : "reviewed";
}

/**
 * One group per place (or per incident when the place isn't known), placed
 * at the point the caller's role may see: exact for vetted roles, otherwise
 * the ward centre. The worst status wins the colour.
 */
export function groupByPlace(items: readonly IncidentSummary[]): PlaceGroup[] {
  const groups = new Map<string, PlaceGroup>();
  for (const i of items) {
    const key = i.place?.id ?? `incident:${i.id}`;
    const at = i.location.precision === "exact" ? i.location.point : i.location.centroid;
    const g = groups.get(key) ?? {
      key,
      name: i.place?.name ?? null,
      lat: at.lat,
      lng: at.lng,
      incidents: [],
      witnesses: 0,
      severity: "reviewed" as Severity,
    };
    g.incidents.push(i);
    g.witnesses += i.witnessCount;
    const s = severityOf(i);
    if (rank[s] > rank[g.severity]) g.severity = s;
    groups.set(key, g);
  }
  return [...groups.values()].sort(
    (a, b) => rank[b.severity] - rank[a.severity] || b.witnesses - a.witnesses,
  );
}

/** Flat projection around the middle of the data; fine at state scale. */
export function project(groups: readonly PlaceGroup[], span = 100) {
  if (groups.length === 0) return new Map<string, { x: number; z: number }>();
  const lats = groups.map((g) => g.lat);
  const lngs = groups.map((g) => g.lng);
  const lat0 = (Math.min(...lats) + Math.max(...lats)) / 2;
  const lng0 = (Math.min(...lngs) + Math.max(...lngs)) / 2;
  const k = Math.cos((lat0 * Math.PI) / 180);
  const w = Math.max(
    (Math.max(...lngs) - Math.min(...lngs)) * k,
    Math.max(...lats) - Math.min(...lats),
    1e-4,
  );
  const scale = span / w;
  return new Map(
    groups.map((g) => [g.key, { x: (g.lng - lng0) * k * scale, z: -(g.lat - lat0) * scale }]),
  );
}
