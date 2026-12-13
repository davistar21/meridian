"use client";

import { useId } from "react";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
    <div className="flex items-center gap-3">
      <Label htmlFor={id} className="text-ink-2">
        {getMessages().language.label}
      </Label>
      <Select value={current} onValueChange={(v) => choose(v as Locale)}>
        <SelectTrigger id={id} className="h-11 min-w-36">
          <SelectValue />
        </SelectTrigger>
        <SelectContent position="popper">
          {OFFERED_LOCALES.map((l) => (
            <SelectItem key={l} value={l}>
              {LOCALE_NAMES[l]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
