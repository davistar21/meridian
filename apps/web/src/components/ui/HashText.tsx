"use client";

import { useState } from "react";
import { CheckIcon, CopyIcon } from "./icons";

export interface HashTextProps {
  /** What this value is, e.g. "Chain head · SHA-256". Also names the copy button. */
  label: string;
  value: string;
  /** Characters kept at each end when shortened. 0 shows the whole value. */
  keep?: number;
}

/** Shorten a long hash for display, grouped in fours for easy comparison. */
export function shortHash(value: string, keep = 12): string {
  const group = (s: string) => s.match(/.{1,4}/g)?.join(" ") ?? s;
  if (!keep || value.length <= keep * 2 + 1) return group(value);
  return `${group(value.slice(0, keep))} … ${group(value.slice(-keep))}`;
}

/**
 * Evidence data (hashes, codes) in Geist Mono with a copy button. Copies the
 * full value, never the shortened one. Never use it for coordinates.
 */
export function HashText({ label, value, keep = 12 }: HashTextProps) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="flex items-center justify-between gap-3 rounded-input bg-ground px-3 py-2.5">
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className="text-[11.5px] font-semibold tracking-[0.08em] text-ink-3 uppercase">
          {label}
        </span>
        <span className="truncate font-mono text-[13.5px] text-ink" title={value}>
          {shortHash(value, keep)}
        </span>
      </div>
      <button
        type="button"
        onClick={copy}
        aria-label={copied ? `${label} copied` : `Copy ${label}`}
        className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-line bg-surface text-ink hover:bg-line-soft"
      >
        {copied ? <CheckIcon className="text-pass" /> : <CopyIcon />}
      </button>
      <span role="status" className="sr-only">
        {copied ? "Copied" : ""}
      </span>
    </div>
  );
}
