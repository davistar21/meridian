"use client";

import dynamic from "next/dynamic";
import { Spinner } from "@/components/ui/spinner";
import { isLocale, LOCALE_COOKIE, setActiveLocale } from "@/messages";

function savedLocale() {
  const match = document.cookie.match(new RegExp(`(?:^|; )${LOCALE_COOKIE}=([^;]*)`));
  return match?.[1];
}

/**
 * Loads the observer app in the browser only, after choosing its language:
 * the screens read their copy when they're imported.
 */
const ObserverApp = dynamic(
  async () => {
    const locale = savedLocale();
    if (isLocale(locale)) setActiveLocale(locale);
    return (await import("./ObserverApp")).ObserverApp;
  },
  {
    ssr: false,
    loading: () => (
      <div className="flex flex-1 items-center justify-center">
        <Spinner />
      </div>
    ),
  },
);

export function CaptureRoot() {
  return <ObserverApp />;
}
