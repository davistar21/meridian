/** Nigeria uses West Africa Time all year (UTC+1, no daylight saving). */
const WAT = "+01:00";
const DAY_MS = 24 * 60 * 60 * 1000;

export interface WindowSettings {
  opens: string; // "HH:MM"
  closes: string; // "HH:MM"
  closesDaysAfter: number;
  lateSubmissionDays: number;
}

export interface ElectionWindow {
  /** Earliest valid capture time. */
  start: Date;
  /** Latest valid capture time. */
  end: Date;
  /** Latest time a report filmed in the window may still be submitted. */
  submitUntil: Date;
}

/** The capture window and submission deadline for one election date (YYYY-MM-DD). */
export function electionWindow(electionDate: string, s: WindowSettings): ElectionWindow {
  const start = new Date(`${electionDate}T${s.opens}:00${WAT}`);
  const closesOnDay = new Date(`${electionDate}T${s.closes}:59.999${WAT}`);
  const end = new Date(closesOnDay.getTime() + s.closesDaysAfter * DAY_MS);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    throw new Error(`Invalid election date or window settings for ${electionDate}`);
  }
  const submitUntil = new Date(end.getTime() + s.lateSubmissionDays * DAY_MS);
  return { start, end, submitUntil };
}

export function isWithin(t: Date, from: Date, to: Date): boolean {
  return t.getTime() >= from.getTime() && t.getTime() <= to.getTime();
}
