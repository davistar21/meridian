"use client";

import type { OfficialKey, PackReport } from "@meridian/verifier";
import { CheckIcon, XIcon } from "lucide-react";
import { useId, useState, type ChangeEvent } from "react";
import { Banner, HashText, StatusBadge } from "@/components/meridian";
import { Spinner } from "@/components/ui/spinner";
import { fill } from "@/lib/incidents/format";
import { getMessages } from "@/messages";

const t = getMessages().verify;

type State =
  | { kind: "idle" }
  | { kind: "checking"; name: string }
  | { kind: "done"; name: string; report: PackReport }
  | { kind: "error"; message: string };

/**
 * Noah's offline verifier, run in the browser. The zip is read from disk and
 * checked with WebCrypto here; nothing is uploaded.
 */
export function PackVerifier() {
  const id = useId();
  const [state, setState] = useState<State>({ kind: "idle" });
  const [officialKeys, setOfficialKeys] = useState<OfficialKey[] | undefined>();
  const [keysError, setKeysError] = useState<string | null>(null);

  async function onKeys(e: ChangeEvent<HTMLInputElement>) {
    setKeysError(null);
    const file = e.target.files?.[0];
    if (!file) return setOfficialKeys(undefined);
    try {
      const parsed: unknown = JSON.parse(await file.text());
      const list = Array.isArray(parsed) ? parsed : (parsed as { keys?: unknown }).keys;
      if (!Array.isArray(list)) throw new Error("not a list");
      setOfficialKeys(list as OfficialKey[]);
    } catch {
      setOfficialKeys(undefined);
      setKeysError(t.badKeys);
    }
  }

  async function onPack(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setState({ kind: "checking", name: file.name });
    try {
      // Loaded on demand so the page itself stays light.
      const { verifyPack } = await import("@meridian/verifier");
      const report = await verifyPack(new Uint8Array(await file.arrayBuffer()), {
        ...(officialKeys ? { officialKeys } : {}),
      });
      setState({ kind: "done", name: file.name, report });
    } catch {
      setState({ kind: "error", message: t.unreadable });
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-4 rounded-xl border border-line bg-surface p-4 sm:grid-cols-2">
        <label className="flex flex-col gap-1.5 text-sm font-medium" htmlFor={`${id}-pack`}>
          {t.choose}
          <input
            id={`${id}-pack`}
            type="file"
            accept=".zip,application/zip"
            onChange={onPack}
            data-testid="pack-input"
            className="rounded-lg border border-line bg-ground p-2 text-sm font-normal file:mr-3 file:rounded-md file:border-0 file:bg-primary-700 file:px-3 file:py-1.5 file:text-white"
          />
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-medium" htmlFor={`${id}-keys`}>
          {t.keys}
          <input
            id={`${id}-keys`}
            type="file"
            accept=".json,application/json"
            onChange={onKeys}
            aria-describedby={`${id}-keys-hint`}
            className="rounded-lg border border-line bg-ground p-2 text-sm font-normal file:mr-3 file:rounded-md file:border-0 file:bg-muted file:px-3 file:py-1.5"
          />
          <span id={`${id}-keys-hint`} className="text-xs font-normal text-ink-2">
            {keysError ?? t.keysHint}
          </span>
        </label>
      </div>

      {state.kind === "checking" && (
        <p className="flex items-center gap-2" role="status">
          <Spinner />
          {t.checking} {state.name}
        </p>
      )}
      {state.kind === "error" && <Banner tone="error">{state.message}</Banner>}
      {state.kind === "done" && <Result report={state.report} />}

      <p className="text-xs text-ink-2">{t.offlineNote}</p>
    </div>
  );
}

function Result({ report }: { report: PackReport }) {
  const failures = report.checks.filter((c) => !c.ok);
  const ordered = [...failures, ...report.checks.filter((c) => c.ok)];
  return (
    <section className="flex flex-col gap-5" aria-live="polite" data-testid="verify-result">
      <div
        className={`flex items-center gap-4 rounded-xl border-2 p-5 ${report.ok ? "border-pass bg-pass-soft text-pass" : "border-flag bg-flag-soft text-flag"}`}
        data-verdict={report.ok ? "pass" : "fail"}
      >
        <span
          aria-hidden="true"
          className={`flex size-12 shrink-0 items-center justify-center rounded-full text-white ${report.ok ? "bg-pass" : "bg-flag"}`}
        >
          {report.ok ? <CheckIcon className="size-7" /> : <XIcon className="size-7" />}
        </span>
        <p className="font-serif text-2xl font-semibold">
          {report.ok ? t.passed : fill(t.failed, { n: failures.length })}
        </p>
      </div>

      <div className="flex flex-col gap-1">
        <HashText label={t.zipHash} value={report.zipSha256} keep={0} />
        <p className="text-xs text-ink-2">{t.zipHashNote}</p>
        {report.packId && (
          <p className="text-sm text-ink-2">{fill(t.pack, { id: report.packId })}</p>
        )}
        {report.incidentId && (
          <p className="text-sm text-ink-2">{fill(t.incident, { id: report.incidentId })}</p>
        )}
      </div>

      <div>
        <h2 className="font-serif text-xl font-semibold">{t.checks}</h2>
        {failures.length > 0 && <p className="text-sm text-ink-2">{t.failedFirst}</p>}
        <ul className="mt-2 divide-y divide-line-soft rounded-xl border border-line bg-surface">
          {ordered.map((c, i) => (
            <li
              key={`${c.subject}-${i}`}
              className="flex items-start gap-3 px-4 py-2.5 text-sm"
              data-ok={c.ok}
            >
              {c.ok ? (
                <CheckIcon aria-label="Passed" className="mt-0.5 size-4 shrink-0 text-pass" />
              ) : (
                <XIcon aria-label="Failed" className="mt-0.5 size-4 shrink-0 text-flag" />
              )}
              <div className="min-w-0">
                <div className="font-mono text-xs break-all text-ink-2">{c.subject}</div>
                <div className={c.ok ? "" : "font-semibold text-flag"}>{c.detail}</div>
              </div>
            </li>
          ))}
        </ul>
      </div>

      {report.issuerKeys.length > 0 && (
        <div>
          <h2 className="font-serif text-xl font-semibold">{t.stamps}</h2>
          <ul className="mt-2 flex flex-col gap-2">
            {report.issuerKeys.map((k) => (
              <li key={k.id} className="flex flex-wrap items-center gap-2 text-sm">
                <span className="font-mono">
                  {fill(t.stampSerial, { serial: k.serial, date: k.electionDate })}
                </span>
                <StatusBadge
                  kind={
                    k.onOfficialList === null ? "inconclusive" : k.onOfficialList ? "pass" : "flag"
                  }
                >
                  {k.onOfficialList === null
                    ? t.official.unknown
                    : k.onOfficialList
                      ? t.official.yes
                      : t.official.no}
                </StatusBadge>
              </li>
            ))}
          </ul>
        </div>
      )}

      {report.notes.length > 0 && (
        <div>
          <h2 className="font-serif text-xl font-semibold">{t.notes}</h2>
          <ul className="mt-2 list-disc pl-5 text-sm">
            {report.notes.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
