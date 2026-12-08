/** Nigeria-time calendar day (YYYY-MM-DD). Nigeria has no daylight saving: UTC + 1 hour. */
export function nigeriaDay(at: Date): string {
  return new Date(at.getTime() + 60 * 60 * 1000).toISOString().slice(0, 10);
}
