"use client";

import { b64urlDecode, sealIdentity } from "@meridian/core";
import { DownloadIcon } from "lucide-react";
import { useState } from "react";
import { Banner } from "@/components/meridian";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { api } from "@/lib/api/endpoints";
import {
  MAX_ROSTER_ROWS,
  readRoster,
  withEscrowRecords,
  type Roster,
} from "@/lib/accreditation/roster";
import { fill } from "@/lib/incidents/format";
import { getMessages } from "@/messages";
import { FilePicker } from "./FilePicker";

const t = getMessages().accreditation;
const r = t.roster;
const BATCH = 200;

type Phase =
  | { kind: "choose"; error: string | null }
  | { kind: "ready"; file: string; roster: Roster }
  | { kind: "sealing"; file: string; roster: Roster; done: number; total: number }
  | {
      kind: "finished";
      file: string;
      roster: Roster;
      escrows: Map<number, string>;
      total: number;
      failed: boolean;
    };

const errors: Record<string, string> = {
  empty: r.empty,
  columns: r.columns,
  too_many: fill(r.tooMany, { max: MAX_ROSTER_ROWS }),
};

/**
 * Roster import (ADR-004): seal every row of the organisation's CSV in this
 * browser, register the sealed records in batches, then hand the same file
 * back with an escrow_record column. Meridian never stores the names.
 */
export function RosterImport() {
  const [phase, setPhase] = useState<Phase>({ kind: "choose", error: null });

  async function open(file: File) {
    const text = await file.text().catch(() => null);
    if (text === null) return setPhase({ kind: "choose", error: r.unreadable });
    const roster = readRoster(text);
    if (typeof roster === "string") {
      return setPhase({ kind: "choose", error: errors[roster] ?? r.unreadable });
    }
    setPhase({ kind: "ready", file: file.name, roster });
  }

  const toSeal = (roster: Roster) =>
    roster.rows.filter((row) => row.fullName && row.phone && !row.escrowRecord);

  async function seal(file: string, roster: Roster) {
    const rows = toSeal(roster);
    const escrows = new Map<number, string>();
    setPhase({ kind: "sealing", file, roster, done: 0, total: rows.length });
    let failed = false;
    try {
      const keys = (await api.custodianKeys.list()).data.items;
      if (keys.length !== 3) throw new Error("custodians");
      const custodians = keys.map((k) => ({ ...k, publicKeySpki: b64urlDecode(k.publicKeySpki) }));
      for (let i = 0; i < rows.length; i += BATCH) {
        const batch = rows.slice(i, i + BATCH);
        const sealed = await Promise.all(
          batch.map((row) =>
            sealIdentity(
              { fullName: row.fullName, phone: row.phone, organisation: row.organisation },
              custodians,
            ),
          ),
        );
        const { escrowIds } = (await api.observers.registerBatch({ escrows: sealed })).data;
        batch.forEach((row, j) => {
          const escrowId = escrowIds[j];
          if (escrowId) escrows.set(row.line, escrowId);
        });
        setPhase({ kind: "sealing", file, roster, done: escrows.size, total: rows.length });
      }
    } catch {
      failed = true;
    }
    setPhase({ kind: "finished", file, roster, escrows, total: rows.length, failed });
  }

  function download(file: string, roster: Roster, escrows: Map<number, string>) {
    const blob = new Blob([withEscrowRecords(roster, escrows)], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = file.replace(/\.csv$/i, "") + "-escrow.csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_20rem]">
      <section
        aria-labelledby="roster-title"
        className="flex flex-col gap-5 rounded-xl border border-line bg-surface p-5 sm:p-6"
      >
        <div className="flex flex-col gap-1">
          <h2 id="roster-title" className="font-serif text-xl font-semibold">
            {r.title}
          </h2>
          <p className="max-w-[65ch] text-sm text-pretty text-ink-2">{r.help}</p>
        </div>

        {phase.kind === "choose" && (
          <>
            {phase.error && <Banner tone="error">{phase.error}</Banner>}
            <div>
              <FilePicker accept=".csv,text/csv" label={r.choose} onFile={(f) => void open(f)} />
            </div>
          </>
        )}

        {phase.kind === "ready" && (
          <Ready
            phase={phase}
            onSeal={() => void seal(phase.file, phase.roster)}
            onReset={() => setPhase({ kind: "choose", error: null })}
            count={toSeal(phase.roster).length}
          />
        )}

        {phase.kind === "sealing" && (
          <div className="flex flex-col gap-2" role="status">
            <p className="text-sm font-medium tabular-nums">
              {fill(r.sealing, { done: phase.done, n: phase.total })}
            </p>
            <div className="h-1.5 overflow-hidden rounded-full bg-line" aria-hidden>
              <div
                className="h-full bg-primary transition-[width] duration-300"
                style={{ width: `${phase.total ? (phase.done / phase.total) * 100 : 0}%` }}
              />
            </div>
          </div>
        )}

        {phase.kind === "finished" && (
          <div className="flex flex-col gap-4">
            {phase.failed ? (
              <Banner tone="error">
                {fill(r.failed, { done: phase.escrows.size, n: phase.total })}
              </Banner>
            ) : (
              <Banner tone="info">{fill(r.done, { n: phase.escrows.size })}</Banner>
            )}
            <p className="max-w-[65ch] text-sm text-pretty text-ink-2">{r.downloadHelp}</p>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Button size="lg" onClick={() => download(phase.file, phase.roster, phase.escrows)}>
                <DownloadIcon aria-hidden />
                {r.download}
              </Button>
              <Button
                size="lg"
                variant="ghost"
                onClick={() => setPhase({ kind: "choose", error: null })}
              >
                {r.start}
              </Button>
            </div>
          </div>
        )}
      </section>
      <aside className="flex flex-col gap-2 px-1 xl:sticky xl:top-6">
        <h2 className="text-sm font-semibold">{t.privacy.title}</h2>
        <p className="text-sm text-pretty text-ink-2">{t.privacy.body}</p>
      </aside>
    </div>
  );
}

function Ready({
  phase,
  count,
  onSeal,
  onReset,
}: {
  phase: Extract<Phase, { kind: "ready" }>;
  count: number;
  onSeal: () => void;
  onReset: () => void;
}) {
  const { roster } = phase;
  const already = roster.rows.filter((row) => row.escrowRecord).length;
  return (
    <div className="flex flex-col gap-4">
      <p className="font-medium tabular-nums">
        {fill(r.summary, { n: roster.rows.length, file: phase.file })}
      </p>
      {roster.incomplete.length > 0 && (
        <Banner tone="info">
          {fill(r.incomplete, {
            n: roster.incomplete.length,
            lines:
              roster.incomplete.slice(0, 8).join(", ") + (roster.incomplete.length > 8 ? "…" : ""),
          })}
        </Banner>
      )}
      {already > 0 && <Banner tone="info">{fill(r.already, { n: already })}</Banner>}
      <div className="flex flex-col gap-2">
        <h3 className="text-sm font-semibold">{r.preview}</h3>
        <div className="overflow-x-auto rounded-lg border border-line">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{r.nameCol}</TableHead>
                <TableHead>{r.phoneCol}</TableHead>
                <TableHead>{r.orgCol}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {roster.rows.slice(0, 5).map((row) => (
                <TableRow key={row.line}>
                  <TableCell>{row.fullName}</TableCell>
                  <TableCell className="tabular-nums">{row.phone}</TableCell>
                  <TableCell>{row.organisation}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </div>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button size="lg" disabled={count === 0} onClick={onSeal}>
          {fill(r.submit, { n: count })}
        </Button>
        <Button size="lg" variant="ghost" onClick={onReset}>
          {r.start}
        </Button>
      </div>
    </div>
  );
}
