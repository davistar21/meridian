import { en } from "./en";
import { pcm } from "./pcm";
import type { DeepPartial, Messages } from "./types";

export const LOCALES = ["en", "pcm", "ha", "yo", "ig"] as const;
export type Locale = (typeof LOCALES)[number];

export const LOCALE_NAMES: Record<Locale, string> = {
  en: "English",
  pcm: "Naijá (Pidgin)",
  ha: "Hausa",
  yo: "Yorùbá",
  ig: "Igbo",
};

/**
 * Translations, filled in by native speakers. Missing keys fall back to
 * English. Never machine-translate civic copy and ship it unreviewed.
 */
const translations: Record<Exclude<Locale, "en">, DeepPartial<Messages>> = {
  pcm,
  ha: {},
  yo: {},
  ig: {},
};

/** Languages with enough copy to offer in the observer app. */
export const OFFERED_LOCALES: readonly Locale[] = ["en", "pcm"];

/** Cookie the observer app reads before it loads its screens. Not personal. */
export const LOCALE_COOKIE = "notes_lang";

let active: Locale = "en";

/**
 * Set before the observer app's screens are imported: they read their copy
 * once, at import. Changing language reloads the app.
 */
export function setActiveLocale(locale: Locale) {
  active = locale;
}

export function activeLocale(): Locale {
  return active;
}

export function isLocale(value: string | undefined): value is Locale {
  return LOCALES.includes(value as Locale);
}

function merge<T extends object>(base: T, over: DeepPartial<T> | undefined): T {
  if (!over) return base;
  const out = { ...base } as Record<string, unknown>;
  for (const [k, v] of Object.entries(over)) {
    const b = (base as Record<string, unknown>)[k];
    // Arrays (lists of points) are replaced whole, not merged key by key.
    out[k] =
      typeof v === "object" && v !== null && !Array.isArray(v)
        ? merge(b as object, v as DeepPartial<object>)
        : (v ?? b);
  }
  return out as T;
}

export function getMessages(locale: Locale = active): Messages {
  return locale === "en" ? en : merge<Messages>(en, translations[locale]);
}

export type { Messages };
