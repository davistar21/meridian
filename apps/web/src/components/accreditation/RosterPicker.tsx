"use client";

import { SearchIcon } from "lucide-react";
import { useId, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { RosterRow } from "@/lib/accreditation/roster";
import { fill } from "@/lib/incidents/format";
import { getMessages } from "@/messages";

const t = getMessages().accreditation;

/**
 * Deployment day with an imported roster: find the person, then deploy their
 * escrow record. The file was read on this computer and isn't sent anywhere.
 */
export function RosterPicker({
  roster,
  onPick,
  onCancel,
}: {
  roster: { name: string; rows: RosterRow[] };
  onPick: (escrowId: string) => void;
  onCancel: () => void;
}) {
  const id = useId();
  const [query, setQuery] = useState("");
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const digits = q.replace(/\D/g, "");
    return roster.rows
      .filter(
        (r) =>
          !q ||
          r.fullName.toLowerCase().includes(q) ||
          r.organisation.toLowerCase().includes(q) ||
          (digits.length >= 3 && r.phone.replace(/\D/g, "").includes(digits)),
      )
      .slice(0, 50);
  }, [roster.rows, query]);

  return (
    <section
      aria-labelledby={`${id}-title`}
      className="flex flex-col gap-4 rounded-xl border border-line bg-surface p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id={`${id}-title`} className="font-serif text-xl font-semibold">
          {roster.name}
        </h2>
        <span className="text-sm text-ink-2 tabular-nums">
          {fill(t.fromRoster.count, { n: roster.rows.length })}
        </span>
      </div>
      <div className="relative">
        <SearchIcon
          aria-hidden
          className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-3"
        />
        <Input
          type="search"
          aria-label={t.fromRoster.search}
          placeholder={t.fromRoster.search}
          className="pl-9"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      <ul className="-mx-2 flex max-h-96 flex-col overflow-y-auto" data-testid="roster-rows">
        {shown.map((r) => (
          <li
            key={r.line}
            className="flex items-center justify-between gap-3 rounded-lg px-2 py-2 hover:bg-muted"
          >
            <span className="flex min-w-0 flex-col">
              <span className="truncate font-medium">{r.fullName}</span>
              <span className="truncate text-sm text-ink-2">
                {[r.organisation, r.phone].filter(Boolean).join(", ")}
              </span>
            </span>
            <Button
              size="sm"
              variant="outline"
              onClick={() => r.escrowRecord && onPick(r.escrowRecord)}
            >
              {t.fromRoster.pick}
            </Button>
          </li>
        ))}
      </ul>
      <Button variant="ghost" className="self-start" onClick={onCancel}>
        {t.fromRoster.cancel}
      </Button>
    </section>
  );
}
