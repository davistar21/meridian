"use client";

import type { PseudonymCredential } from "@meridian/core";
import { useEffect, useState } from "react";
import { Banner } from "@/components/meridian";
import { Spinner } from "@/components/ui/spinner";
import { raiseAlert } from "@/lib/observer/alert";
import { hasVault, loadCredentials, saveCredentials, type Unlocked } from "@/lib/observer/vault";
import { getMessages } from "@/messages";
import { Calculator } from "./Calculator";
import { DescribeScreen } from "./DescribeScreen";
import { EnrolScreen } from "./EnrolScreen";
import { HomeScreen, useOutbox } from "./HomeScreen";
import { PinLock } from "./PinLock";
import { PinSetup, Welcome } from "./PinSetup";
import { Recorder, type Capture } from "./Recorder";

const t = getMessages().capture;

type Screen =
  | { kind: "loading" }
  | { kind: "unsupported" }
  | { kind: "welcome" }
  | { kind: "pins" }
  | { kind: "locked" }
  | { kind: "enrol"; session: Unlocked }
  | { kind: "home"; session: Unlocked; credentials: Credentials; notice: string | null }
  | { kind: "record"; session: Unlocked; credentials: Credentials; mode: "video" | "photo" }
  | { kind: "describe"; session: Unlocked; credentials: Credentials; capture: Capture }
  | { kind: "decoy"; session: Unlocked; credentials: Credentials | null };

/** One per ward the observer covers. */
type Credentials = PseudonymCredential[];

const supported = () =>
  typeof indexedDB !== "undefined" &&
  typeof crypto?.subtle !== "undefined" &&
  typeof MediaRecorder !== "undefined";

/**
 * The observer app: welcome → PINs → enrol → home → record → describe.
 * Opening with the safety PIN shows a calculator instead, and the outbox
 * keeps sending behind it, starting with a silent alert to the situation room.
 */
export function ObserverApp() {
  const [screen, setScreen] = useState<Screen>({ kind: "loading" });

  // Lets the app open with no signal and be installed as "Notes".
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/capture-sw.js", { scope: "/capture" }).catch(() => {
      // Without it the app still works online; nothing to tell the observer.
    });
  }, []);

  useEffect(() => {
    let current = true;
    if (!supported()) {
      queueMicrotask(() => current && setScreen({ kind: "unsupported" }));
    } else {
      void hasVault().then(
        (has) => current && setScreen({ kind: has ? "locked" : "welcome" }),
        () => current && setScreen({ kind: "unsupported" }),
      );
    }
    return () => {
      current = false;
    };
  }, []);

  async function opened(session: Unlocked) {
    const credentials = await loadCredentials(session.key);
    if (session.duress) {
      // Whatever goes wrong here, the calculator must still open.
      if (credentials) await raiseAlert(session.key, credentials).catch(() => undefined);
      return setScreen({ kind: "decoy", session, credentials });
    }
    setScreen(
      credentials?.length
        ? { kind: "home", session, credentials, notice: null }
        : { kind: "enrol", session },
    );
  }

  switch (screen.kind) {
    case "loading":
      return (
        <div className="flex flex-1 items-center justify-center" aria-label={t.loading}>
          <Spinner />
        </div>
      );
    case "unsupported":
      return <Banner tone="error">{t.unsupported}</Banner>;
    case "welcome":
      return <Welcome onNext={() => setScreen({ kind: "pins" })} />;
    case "pins":
      return <PinSetup onDone={(s) => void opened(s)} />;
    case "locked":
      return <PinLock onUnlock={(s) => void opened(s)} />;
    case "enrol":
      return (
        <EnrolScreen
          onEnrolled={async (credentials) => {
            await saveCredentials(screen.session.key, credentials);
            setScreen({ kind: "home", session: screen.session, credentials, notice: null });
          }}
        />
      );
    case "home":
      return (
        <HomeScreen
          vaultKey={screen.session.key}
          credentials={screen.credentials}
          notice={screen.notice}
          onRecord={(mode) => setScreen({ ...screen, kind: "record", mode })}
          onLock={() => setScreen({ kind: "locked" })}
        />
      );
    case "record":
      return (
        <Recorder
          mode={screen.mode}
          onCancel={() => setScreen({ ...screen, kind: "home", notice: null })}
          onDone={(capture) => setScreen({ ...screen, kind: "describe", capture })}
        />
      );
    case "describe":
      return (
        <DescribeScreen
          capture={screen.capture}
          credentials={screen.credentials}
          vaultKey={screen.session.key}
          duress={screen.session.duress}
          onDiscard={() => setScreen({ ...screen, kind: "home", notice: null })}
          onSaved={() => setScreen({ ...screen, kind: "home", notice: t.describe.saved })}
        />
      );
    case "decoy":
      return (
        <>
          {screen.credentials && (
            <BackgroundSender vaultKey={screen.session.key} credentials={screen.credentials} />
          )}
          <Calculator />
        </>
      );
  }
}

/** Keeps the outbox sending behind the decoy calculator; renders nothing. */
function BackgroundSender(props: { vaultKey: CryptoKey; credentials: Credentials }) {
  useOutbox(props.vaultKey, props.credentials, true);
  return null;
}
