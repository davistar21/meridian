"use client";

import {
  POLLING_UNIT_IMPORT_MAX_ROWS,
  type ImportPollingUnitsResponse,
  type PollingUnitImportRow,
} from "@meridian/core";
import { DownloadIcon } from "lucide-react";
import { useState } from "react";
import { FilePicker } from "@/components/accreditation/FilePicker";
import { Banner } from "@/components/meridian";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api/endpoints";
import { toCsv } from "@/lib/accreditation/roster";
import { readPollingUnits, TEMPLATE_HEADER, type Problem } from "@/lib/geo/pollingUnitCsv";
import { fill } from "@/lib/incidents/format";
import { getMessages } from "@/messages";

const t = getMessages().integrations.pollingUnits;

type Counts = Omit<ImportPollingUnitsResponse, "dryRun">;

type Phase =
  | { kind: "idle" }
  | { kind: "error"; message: string }
  | { kind: "checking"; file: string; done: number; total: number }
  | {
      kind: "preview";
      file: string;
      rows: PollingUnitImportRow[];
      problems: Problem[];
      counts: Counts;
    }
  | { kind: "importing"; file: string; done: number; total: number }
  | { kind: "done"; file: string; counts: Counts };

const ZERO: Counts = {
  newStates: 0,
  newLgas: 0,
  newWards: 0,
  newPollingUnits: 0,
  updatedPollingUnits: 0,
  unchangedPollingUnits: 0,
};

const add = (a: Counts, b: Counts): Counts => ({
  newStates: a.newStates + b.newStates,
  newLgas: a.newLgas + b.newLgas,
  newWards: a.newWards + b.newWards,
  newPollingUnits: a.newPollingUnits + b.newPollingUnits,
  updatedPollingUnits: a.updatedPollingUnits + b.updatedPollingUnits,
  unchangedPollingUnits: a.unchangedPollingUnits + b.unchangedPollingUnits,
});

function chunks<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/**
 * Admin: load INEC's polling-unit list. The file is read in the browser,
 * checked, previewed with a dry run, and only written after a confirm.
 */
export function PollingUnitImport() {
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });

  // Sent ward by ward so a ward never straddles two requests (its centroid is
  // recomputed per request). A dry run of a later chunk can't see an earlier
  // chunk's new state or LGA, so the preview may count one twice; the real run
  // doesn't.
  function batches(rows: PollingUnitImportRow[]) {
    const byWard = new Map<string, PollingUnitImportRow[]>();
    for (const r of rows) {
      const ward = r.code.slice(0, 8);
      byWard.set(ward, [...(byWard.get(ward) ?? []), r]);
    }
    const out: PollingUnitImportRow[][] = [];
    let current: PollingUnitImportRow[] = [];
    for (const group of byWard.values()) {
      if (current.length + group.length > POLLING_UNIT_IMPORT_MAX_ROWS && current.length > 0) {
        out.push(current);
        current = [];
      }
      current.push(...group);
    }
    if (current.length > 0) out.push(current);
    return out.flatMap((b) => chunks(b, POLLING_UNIT_IMPORT_MAX_ROWS));
  }

  async function run(
    rows: PollingUnitImportRow[],
    dryRun: boolean,
    onStep: (done: number) => void,
  ) {
    let total = ZERO;
    let done = 0;
    for (const batch of batches(rows)) {
      const res = await api.geo.importPollingUnits({ rows: batch, dryRun });
      total = add(total, res.data);
      done += batch.length;
      onStep(done);
    }
    return total;
  }

  async function onFile(file: File) {
    const parsed = readPollingUnits(await file.text());
    if (parsed.kind === "error") {
      setPhase({
        kind: "error",
        message:
          parsed.error === "columns"
            ? fill(t.columns, { missing: (parsed.missing ?? []).join(", ") })
            : t[parsed.error],
      });
      return;
    }
    if (parsed.rows.length === 0) {
      setPhase({ kind: "error", message: t.nothingValid });
      return;
    }
    const total = parsed.rows.length;
    setPhase({ kind: "checking", file: file.name, done: 0, total });
    try {
      const counts = await run(parsed.rows, true, (done) =>
        setPhase({ kind: "checking", file: file.name, done, total }),
      );
      setPhase({
        kind: "preview",
        file: file.name,
        rows: parsed.rows,
        problems: parsed.problems,
        counts,
      });
    } catch {
      setPhase({ kind: "error", message: t.failed });
    }
  }

  async function commit(file: string, rows: PollingUnitImportRow[]) {
    const total = rows.length;
    setPhase({ kind: "importing", file, done: 0, total });
    try {
      const counts = await run(rows, false, (done) =>
        setPhase({ kind: "importing", file, done, total }),
      );
      setPhase({ kind: "done", file, counts });
    } catch {
      setPhase({ kind: "error", message: t.failedPartway });
    }
  }

  function template() {
    const blob = new Blob(
      [
        toCsv([
          TEMPLATE_HEADER,
          [
            "24-10-01-003",
            "LGEA Primary School, Oke-Ira",
            "Anifowoshe",
            "Ikeja",
            "Lagos",
            "6.6018",
            "3.3515",
          ],
        ]),
      ],
      { type: "text/csv" },
    );
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "polling-units-template.csv";
    a.click();
    URL.revokeObjectURL(a.href);
  }

  const busy = phase.kind === "checking" || phase.kind === "importing";

  return (
    <div className="flex max-w-3xl flex-col gap-4 rounded-xl border border-line bg-surface p-4">
      <p className="text-sm text-pretty text-ink-2">{t.help}</p>
      <div className="flex flex-wrap gap-2">
        <FilePicker
          accept=".csv,text/csv"
          label={t.choose}
          onFile={(f) => void onFile(f)}
          size="default"
        />
        <Button variant="ghost" onClick={template} disabled={busy}>
          <DownloadIcon aria-hidden />
          {t.template}
        </Button>
      </div>

      {phase.kind === "error" && <Banner tone="error">{phase.message}</Banner>}

      {busy && (
        <div className="flex flex-col gap-2" aria-live="polite">
          <span className="text-sm">
            {fill(phase.kind === "checking" ? t.checking : t.importing, {
              done: phase.done.toLocaleString(),
              total: phase.total.toLocaleString(),
            })}
          </span>
          <div
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={phase.total}
            aria-valuenow={phase.done}
            className="h-2 overflow-hidden rounded-full bg-line-soft"
          >
            <div
              className="h-full bg-primary transition-[width] duration-300"
              style={{ width: `${(phase.done / phase.total) * 100}%` }}
            />
          </div>
        </div>
      )}

      {phase.kind === "preview" && (
        <div className="flex flex-col gap-3">
          <h3 className="font-medium">{fill(t.previewTitle, { file: phase.file })}</h3>
          <CountList counts={phase.counts} />
          {phase.problems.length > 0 && (
            <Banner tone="info">
              {fill(t.skipped, {
                n: phase.problems.length.toLocaleString(),
                lines: phase.problems
                  .slice(0, 6)
                  .map((p) => `${p.line} (${t.reason[p.reason]})`)
                  .join(", "),
              })}
            </Banner>
          )}
          <div className="flex gap-2">
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button>{fill(t.import, { n: phase.rows.length.toLocaleString() })}</Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>
                    {fill(t.confirmTitle, { n: phase.rows.length.toLocaleString() })}
                  </AlertDialogTitle>
                  <AlertDialogDescription>{t.confirmBody}</AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>{t.cancel}</AlertDialogCancel>
                  <AlertDialogAction onClick={() => void commit(phase.file, phase.rows)}>
                    {t.confirm}
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
            <Button variant="ghost" onClick={() => setPhase({ kind: "idle" })}>
              {t.cancel}
            </Button>
          </div>
        </div>
      )}

      {phase.kind === "done" && (
        <div className="flex flex-col gap-3">
          <Banner tone="info">{fill(t.doneTitle, { file: phase.file })}</Banner>
          <CountList counts={phase.counts} />
        </div>
      )}
    </div>
  );
}

function CountList({ counts }: { counts: Counts }) {
  const items: [string, number][] = [
    [t.counts.newPollingUnits, counts.newPollingUnits],
    [t.counts.updatedPollingUnits, counts.updatedPollingUnits],
    [t.counts.unchangedPollingUnits, counts.unchangedPollingUnits],
    [t.counts.newWards, counts.newWards],
    [t.counts.newLgas, counts.newLgas],
    [t.counts.newStates, counts.newStates],
  ];
  return (
    <dl className="grid grid-cols-2 gap-x-6 gap-y-1 text-sm sm:grid-cols-3">
      {items.map(([label, n]) => (
        <div key={label} className="flex justify-between gap-3 border-b border-line-soft py-1">
          <dt className="text-ink-2">{label}</dt>
          <dd className="font-medium tabular-nums">{n.toLocaleString()}</dd>
        </div>
      ))}
    </dl>
  );
}
