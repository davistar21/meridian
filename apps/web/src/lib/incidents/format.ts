import type { IncidentSummary } from "@meridian/core";

/** PRD v0.4: no review yet, or reports arrived after the last one. */
export function needsReview(i: Pick<IncidentSummary, "latestReview" | "reportsSinceReview">) {
  return !i.latestReview || (i.reportsSinceReview ?? 0) > 0;
}

/** Fills "{name}" slots in a message. */
export function fill(template: string, values: Record<string, string | number>) {
  return template.replace(/\{(\w+)\}/g, (m, k: string) => String(values[k] ?? m));
}

const timeFmt = new Intl.DateTimeFormat("en-NG", {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Africa/Lagos",
});
const dateTimeFmt = new Intl.DateTimeFormat("en-NG", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Africa/Lagos",
});

/** Election-day times are always shown in Lagos time (WAT), whatever the browser says. */
export const formatTime = (iso: string | Date) => timeFmt.format(new Date(iso));
export const formatDateTime = (iso: string | Date) => dateTimeFmt.format(new Date(iso));

/** "40 m" / "3.1 km" */
export function formatDistance(m: number) {
  return m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(1)} km`;
}
