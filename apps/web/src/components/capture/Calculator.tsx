"use client";

import { useState } from "react";
import { getMessages } from "@/messages";

const t = getMessages().capture.calculator;
const KEYS = ["7", "8", "9", "÷", "4", "5", "6", "×", "1", "2", "3", "−", "0", ".", "=", "+"];

/** Left-to-right arithmetic, enough to look and work like a basic calculator. */
function evaluate(expr: string): string {
  const tokens = expr.match(/\d+\.?\d*|[+−×÷]/g) ?? [];
  let acc = Number(tokens[0] ?? 0);
  for (let i = 1; i < tokens.length; i += 2) {
    const n = Number(tokens[i + 1] ?? 0);
    const op = tokens[i];
    acc =
      op === "+" ? acc + n : op === "−" ? acc - n : op === "×" ? acc * n : n === 0 ? NaN : acc / n;
  }
  return Number.isFinite(acc) ? String(Math.round(acc * 1e8) / 1e8) : "Error";
}

/**
 * What the safety PIN opens: a working calculator. The outbox keeps sending
 * in the background while it's on screen.
 */
export function Calculator() {
  const [display, setDisplay] = useState("0");

  function press(k: string) {
    if (k === "=") return setDisplay(evaluate(display));
    setDisplay((d) => {
      const fresh = d === "0" || d === "Error";
      if (!fresh) return d + k;
      return /[+−×÷]/.test(k) ? `0${k}` : k;
    });
  }

  return (
    <section className="flex flex-1 flex-col gap-4" aria-label={t.title}>
      <output
        className="mt-auto block rounded-xl bg-surface p-4 text-right text-4xl tabular-nums"
        aria-live="polite"
      >
        {display}
      </output>
      <div className="grid grid-cols-4 gap-2">
        <button
          type="button"
          className="col-span-4 h-12 rounded-xl bg-muted text-lg"
          onClick={() => setDisplay("0")}
        >
          {t.clear}
        </button>
        {KEYS.map((k) => (
          <button
            key={k}
            type="button"
            className="h-16 rounded-xl bg-surface text-2xl active:bg-muted"
            onClick={() => press(k)}
          >
            {k}
          </button>
        ))}
      </div>
    </section>
  );
}
