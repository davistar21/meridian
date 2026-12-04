import { en, type Messages } from "./en";

export const LOCALES = ["en", "pcm", "ha", "yo", "ig"] as const;
export type Locale = (typeof LOCALES)[number];

export const LOCALE_NAMES: Record<Locale, string> = {
  en: "English",
  pcm: "Naijá (Pidgin)",
  ha: "Hausa",
  yo: "Yorùbá",
  ig: "Igbo",
};

type DeepPartial<T> = { [K in keyof T]?: T[K] extends string ? string : DeepPartial<T[K]> };

/**
 * Translations, filled in by native speakers. Missing keys fall back to
 * English. Never machine-translate civic copy and ship it unreviewed.
 */
const translations: Record<Exclude<Locale, "en">, DeepPartial<Messages>> = {
  pcm: {},
  ha: {},
  yo: {},
  ig: {},
};

function merge<T extends object>(base: T, over: DeepPartial<T> | undefined): T {
  if (!over) return base;
  const out = { ...base } as Record<string, unknown>;
  for (const [k, v] of Object.entries(over)) {
    const b = (base as Record<string, unknown>)[k];
    out[k] = typeof v === "object" && v !== null ? merge(b as object, v) : (v ?? b);
  }
  return out as T;
}

export function getMessages(locale: Locale = "en"): Messages {
  return locale === "en" ? en : merge<Messages>(en, translations[locale]);
}

export type { Messages };
