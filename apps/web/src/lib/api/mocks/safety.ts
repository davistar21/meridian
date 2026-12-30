import type { SafetyAlert } from "@meridian/core";

/** Safety alerts for mock mode. Starts empty; typing the safety PIN adds one. */
let alerts: SafetyAlert[] = [];

export function raise(openedAt: string) {
  alerts = [
    { id: crypto.randomUUID(), wardName: "Demo Ward 3", openedAt, lastPlaceName: null },
    ...alerts,
  ];
  return { ok: true };
}

export const list = () => ({ items: alerts });

export function handled(id: string) {
  alerts = alerts.filter((a) => a.id !== id);
  return { ok: true };
}
