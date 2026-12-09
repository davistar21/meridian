"use client";

import type { PseudonymCredential } from "@meridian/core";
import { CameraIcon, LockIcon, VideoIcon } from "lucide-react";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { Banner } from "@/components/meridian";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { fill, formatTime } from "@/lib/incidents/format";
import { clearSent, flushOutbox, listOutbox, type OutboxItem } from "@/lib/observer/outbox";
import { loadWardPlaces } from "@/lib/observer/places";
import { getMessages } from "@/messages";
import { LanguagePicker } from "./LanguagePicker";
import { requestMotionPermission } from "./sensors";

const m = getMessages();
const t = m.capture.home;
const RETRY_MS = 30_000;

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
 * every 30 seconds while the app is open. Used by the decoy calculator too.
 */
export function useOutbox(vaultKey: CryptoKey, credential: PseudonymCredential) {
  const [items, setItems] = useState<OutboxItem[] | null>(null);
  const [sending, setSending] = useState(false);
  const online = useOnline();

  const send = useCallback(async () => {
    setSending(true);
    try {
      await flushOutbox(vaultKey, credential);
    } finally {
      setItems(await listOutbox());
      setSending(false);
    }
  }, [vaultKey, credential]);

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
    // Keep the ward's places on the phone so a report can name one offline.
    void loadWardPlaces(vaultKey, credential.wardId).catch(() => undefined);
    return () => clearTimeout(back);
  }, [online, send, vaultKey, credential.wardId]);

  return { items, sending, online, send, refresh: async () => setItems(await listOutbox()) };
}

export function HomeScreen({
  vaultKey,
  credential,
  notice,
  onRecord,
  onLock,
}: {
  vaultKey: CryptoKey;
  credential: PseudonymCredential;
  notice: string | null;
  onRecord: (mode: "video" | "photo") => void;
  onLock: () => void;
}) {
  const { items, sending, online, send, refresh } = useOutbox(vaultKey, credential);
  const waiting = items?.filter((i) => i.status === "waiting" || i.status === "sending") ?? [];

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
            {t.day} {credential.electionDate}
          </p>
        </div>
        <Button variant="ghost" size="sm" onClick={onLock}>
          <LockIcon aria-hidden="true" />
          {t.lock}
        </Button>
      </header>

      {!online && <Banner tone="offline">{t.offline}</Banner>}
      {notice && <Banner tone="info">{notice}</Banner>}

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
          {items?.map((i) => (
            <li
              key={i.id}
              className="flex items-center justify-between rounded-xl bg-surface px-4 py-3 text-sm"
              data-testid="outbox-item"
              data-status={i.status}
            >
              <span>{fill(t.report, { time: formatTime(i.createdAt) })}</span>
              <span className={i.status === "rejected" ? "font-semibold text-flag" : "text-ink-2"}>
                {t.status[i.status]}
              </span>
            </li>
          ))}
        </ul>
        {items?.some((i) => i.status === "rejected") && (
          <p className="text-xs text-ink-2">{t.rejectedHelp}</p>
        )}
        {items?.some((i) => i.status === "sent") && (
          <Button
            variant="ghost"
            size="sm"
            className="self-start"
            onClick={() => void clearSent().then(refresh)}
          >
            {t.clearSent}
          </Button>
        )}
      </section>
      <div className="mt-auto pt-2">
        <LanguagePicker />
      </div>
    </section>
  );
}
