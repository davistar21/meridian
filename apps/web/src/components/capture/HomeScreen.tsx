"use client";

import type { PseudonymCredential } from "@meridian/core";
import type { IncidentType, Place } from "@meridian/core";
import { CameraIcon, LockIcon, VideoIcon } from "lucide-react";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { Banner, ConfirmDialog, StatusBadge, type StatusKind } from "@/components/meridian";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { fill, formatTime } from "@/lib/incidents/format";
import {
  clearSent,
  flushOutbox,
  listOutbox,
  readLabel,
  type OutboxItem,
  type OutboxLabel,
} from "@/lib/observer/outbox";
import { loadPlaces } from "@/lib/observer/places";
import { getMessages } from "@/messages";
import { LanguagePicker } from "./LanguagePicker";
import { requestMotionPermission } from "./sensors";

const m = getMessages();
const t = m.capture.home;
const RETRY_MS = 30_000;

const statusKind: Record<OutboxItem["status"], StatusKind> = {
  waiting: "inconclusive",
  sending: "inconclusive",
  sent: "pass",
  rejected: "flag",
};

/** "2026-12-09" → "Wed 9 Dec", read as a calendar date (no time zone shift). */
function electionDay(date: string) {
  const [y, mo, d] = date.split("-").map(Number);
  if (!y || !mo || !d) return date;
  return new Intl.DateTimeFormat("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(y, mo - 1, d)));
}

/** Decrypts each item's label and the ward's place names, for the outbox rows. */
function useLabels(vaultKey: CryptoKey, wardIds: readonly string[], items: OutboxItem[] | null) {
  const wardKey = wardIds.join(",");
  const [labels, setLabels] = useState<Record<string, OutboxLabel>>({});
  const [places, setPlaces] = useState<Record<string, Place>>({});

  useEffect(() => {
    let current = true;
    void loadPlaces(vaultKey, wardKey.split(","))
      .then((list) => current && setPlaces(Object.fromEntries(list.map((p) => [p.id, p]))))
      .catch(() => undefined);
    return () => {
      current = false;
    };
  }, [vaultKey, wardKey]);

  useEffect(() => {
    let current = true;
    void Promise.all(
      (items ?? []).map(async (i) => [i.id, await readLabel(vaultKey, i)] as const),
    ).then((pairs) => {
      if (!current) return;
      setLabels(Object.fromEntries(pairs.filter((p): p is [string, OutboxLabel] => p[1] !== null)));
    });
    return () => {
      current = false;
    };
  }, [vaultKey, items]);

  return { labels, places };
}

const subscribeOnline = (cb: () => void) => {
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => {
    window.removeEventListener("online", cb);
    window.removeEventListener("offline", cb);
  };
};

export function useOnline() {
  return useSyncExternalStore(
    subscribeOnline,
    () => navigator.onLine,
    () => true,
  );
}

/**
 * Keeps the outbox moving: sends now, when the connection comes back, and
 * every 30 seconds while the app is open. Used by the decoy calculator too,
 * with `duress` on, so what it sends is marked as sent under duress.
 */
export function useOutbox(vaultKey: CryptoKey, credentials: PseudonymCredential[], duress = false) {
  const wardKey = credentials.map((c) => c.wardId).join(",");
  const [items, setItems] = useState<OutboxItem[] | null>(null);
  const [sending, setSending] = useState(false);
  const online = useOnline();

  const send = useCallback(async () => {
    setSending(true);
    try {
      await flushOutbox(vaultKey, credentials, duress);
    } finally {
      setItems(await listOutbox());
      setSending(false);
    }
  }, [vaultKey, credentials, duress]);

  useEffect(() => {
    let current = true;
    void listOutbox().then((list) => current && setItems(list));
    // Timers, not direct calls: the first send starts right after this render.
    const first = setTimeout(() => void send(), 0);
    const timer = setInterval(() => void send(), RETRY_MS);
    return () => {
      current = false;
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [send]);

  useEffect(() => {
    if (!online) return;
    const back = setTimeout(() => void send(), 0);
    // Keep the wards' places on the phone so a report can name one offline.
    void loadPlaces(vaultKey, wardKey.split(",")).catch(() => undefined);
    return () => clearTimeout(back);
  }, [online, send, vaultKey, wardKey]);

  return { items, sending, online, send, refresh: async () => setItems(await listOutbox()) };
}

export function HomeScreen({
  vaultKey,
  credentials,
  notice,
  onRecord,
  onLock,
}: {
  vaultKey: CryptoKey;
  credentials: PseudonymCredential[];
  notice: string | null;
  onRecord: (mode: "video" | "photo") => void;
  onLock: () => void;
}) {
  const { items, sending, online, send, refresh } = useOutbox(vaultKey, credentials);
  const waiting = items?.filter((i) => i.status === "waiting" || i.status === "sending") ?? [];
  const { labels, places } = useLabels(
    vaultKey,
    credentials.map((c) => c.wardId),
    items,
  );

  async function start(mode: "video" | "photo") {
    await requestMotionPermission(); // must run inside the tap on iOS
    onRecord(mode);
  }

  return (
    <section className="flex flex-1 flex-col gap-5">
      <header className="flex items-start justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{m.capture.appName}</h1>
          <p className="text-sm text-ink-2">
            {t.day} · {electionDay(credentials[0]?.electionDate ?? "")}
          </p>
        </div>
        <Button variant="ghost" size="sm" onClick={onLock}>
          <LockIcon aria-hidden="true" />
          {t.lock}
        </Button>
      </header>

      {/* One status line at a time: being offline matters more than the last notice. */}
      {!online ? (
        <Banner tone="offline">{t.offline}</Banner>
      ) : (
        notice && <Banner tone="info">{notice}</Banner>
      )}

      <div className="grid grid-cols-2 gap-3">
        <Button
          size="lg"
          className="h-24 flex-col gap-2 text-base"
          onClick={() => void start("video")}
        >
          <VideoIcon aria-hidden="true" className="size-6" />
          {m.capture.recordVideo}
        </Button>
        <Button
          size="lg"
          variant="outline"
          className="h-24 flex-col gap-2 text-base"
          onClick={() => void start("photo")}
        >
          <CameraIcon aria-hidden="true" className="size-6" />
          {m.capture.takePhoto}
        </Button>
      </div>
      <p className="text-xs text-ink-2">{m.capture.liveOnly}</p>

      <section aria-labelledby="outbox-title" className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <h2 id="outbox-title" className="text-lg font-semibold">
            {m.capture.outbox}
          </h2>
          <Button
            variant="outline"
            size="sm"
            disabled={sending || waiting.length === 0}
            onClick={() => void send()}
          >
            {sending && <Spinner />}
            {sending ? t.sending : t.sendNow}
          </Button>
        </div>
        <p className="text-sm" aria-live="polite" data-testid="outbox-summary">
          {items === null
            ? null
            : items.length === 0
              ? t.nothingYet
              : waiting.length > 0
                ? fill(t.waiting, { n: waiting.length })
                : t.allSent}
        </p>
        <ul className="flex flex-col gap-2">
          {items?.map((i) => {
            const label = labels[i.id];
            const place = label ? places[label.placeId] : undefined;
            const Icon = label?.captureType === "video" ? VideoIcon : CameraIcon;
            return (
              <li
                key={i.id}
                className="flex items-center gap-3 rounded-xl border border-line bg-surface px-3 py-3"
                data-testid="outbox-item"
                data-status={i.status}
              >
                <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-line-soft">
                  <Icon aria-hidden="true" className="size-5 text-ink-2" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-semibold">
                    {label
                      ? m.incidentTypes[label.observerType as IncidentType]
                      : fill(t.report, { time: formatTime(i.createdAt) })}
                  </span>
                  <span className="block truncate text-[13px] text-ink-2">
                    {[place?.name, formatTime(i.createdAt)].filter(Boolean).join(" · ")}
                  </span>
                </span>
                <StatusBadge kind={statusKind[i.status]}>{t.status[i.status]}</StatusBadge>
              </li>
            );
          })}
        </ul>
        {items?.some((i) => i.status === "rejected") && (
          <p className="text-xs text-ink-2">{t.rejectedHelp}</p>
        )}
        {items?.some((i) => i.status === "sent") && (
          <ConfirmDialog
            title={t.clearTitle}
            body={t.clearBody}
            confirm={t.clearConfirm}
            cancel={t.keepList}
            onConfirm={() => void clearSent().then(refresh)}
          >
            <Button variant="ghost" size="sm" className="self-start">
              {t.clearSent}
            </Button>
          </ConfirmDialog>
        )}
      </section>
      <div className="mt-auto pt-2">
        <LanguagePicker />
      </div>
    </section>
  );
}
