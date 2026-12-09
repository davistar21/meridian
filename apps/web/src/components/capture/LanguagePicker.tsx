"use client";

import { useId } from "react";
import {
  activeLocale,
  getMessages,
  LOCALE_COOKIE,
  LOCALE_NAMES,
  OFFERED_LOCALES,
  type Locale,
} from "@/messages";

/** Saves the choice in a cookie and reloads, so every screen picks it up. */
export function LanguagePicker() {
  const id = useId();
  const current = activeLocale();
  function choose(locale: Locale) {
    document.cookie = `${LOCALE_COOKIE}=${locale}; path=/capture; max-age=31536000; samesite=strict`;
    window.location.reload();
  }
  return (
    <div className="flex items-center gap-2 text-sm">
      <label htmlFor={id} className="text-ink-2">
        {getMessages().language.label}
      </label>
      <select
        id={id}
        value={current}
        onChange={(e) => choose(e.target.value as Locale)}
        className="rounded-lg border border-line bg-surface px-2 py-1"
      >
        {OFFERED_LOCALES.map((l) => (
          <option key={l} value={l}>
            {LOCALE_NAMES[l]}
          </option>
        ))}
      </select>
    </div>
  );
}
