"use client";

import type { SafetyAlert } from "@meridian/core";
import { useCallback, useEffect, useState } from "react";
import { Banner, MockOutline } from "@/components/meridian";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api/endpoints";
import { fill, formatDateTime } from "@/lib/incidents/format";
import { getMessages } from "@/messages";

const t = getMessages().safetyAlerts;
const REFRESH_MS = 15_000;

/**
 * Observers who typed the safety PIN, above the incident queue. Shows nothing
 * when there are none, and says so when it couldn't check.
 */
export function SafetyAlerts({ canHandle }: { canHandle: boolean }) {
  const [alerts, setAlerts] = useState<SafetyAlert[]>([]);
  const [mocked, setMocked] = useState(false);
  const [failed, setFailed] = useState<"load" | "handle" | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await api.safetyAlerts.list();
      setAlerts(res.data.items);
      setMocked(res.mocked);
      setFailed(null);
    } catch {
      setFailed("load"); // keep showing the last good list
    }
  }, []);

  useEffect(() => {
    const first = setTimeout(() => void load(), 0);
    // Also in a background tab, unlike the queue: this one can't wait.
    const timer = setInterval(() => void load(), REFRESH_MS);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [load]);

  async function handle(id: string) {
    setBusy(id);
    try {
      await api.safetyAlerts.handled(id);
      setAlerts((list) => list.filter((a) => a.id !== id));
      setFailed(null);
    } catch {
      setFailed("handle");
    } finally {
      setBusy(null);
    }
  }

  if (alerts.length === 0 && !failed) return null;
  return (
    <section aria-label={t.title} className="flex flex-col gap-3">
      {failed && <Banner tone="error">{failed === "load" ? t.loadFailed : t.handleFailed}</Banner>}
      {alerts.length > 0 && (
        <MockOutline mocked={mocked}>
          <div className="flex flex-col gap-3">
            {alerts.map((a) => (
              <Banner key={a.id} tone="duress" title={fill(t.atRisk, { ward: a.wardName })}>
                <span data-testid="safety-alert">
                  {fill(t.when, { time: formatDateTime(a.openedAt) })}{" "}
                  {a.lastPlaceName && `${fill(t.lastPlace, { place: a.lastPlaceName })} `}
                  {t.unknown}
                </span>
                {canHandle && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="mt-2 block"
                    disabled={busy === a.id}
                    onClick={() => void handle(a.id)}
                  >
                    {t.handled}
                  </Button>
                )}
              </Banner>
            ))}
          </div>
        </MockOutline>
      )}
    </section>
  );
}
