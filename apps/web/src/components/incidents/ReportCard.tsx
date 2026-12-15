"use client";

import type { IncidentType, ReportSummary, Verdict } from "@meridian/core";
import { useState } from "react";
import { StatusBadge, type StatusKind } from "@/components/meridian";
import { fill, formatDateTime, formatDistance } from "@/lib/incidents/format";
import { getMessages } from "@/messages";

const m = getMessages();
const t = m.incident;

/** Beyond this, the GPS fix is shown as a flag; the report is never moved. */
const GPS_FLAG_M = 500;

const verdictKind: Record<Verdict, StatusKind> = {
  pass: "pass",
  flag: "flag",
  inconclusive: "inconclusive",
};

function Check({ label, verdict }: { label: string; verdict: Verdict }) {
  return (
    <li className="flex items-center justify-between gap-3 py-1.5">
      <span className="min-w-0 text-sm">{label}</span>
      <span className="shrink-0">
        <StatusBadge kind={verdictKind[verdict]}>{t.verdicts[verdict]}</StatusBadge>
      </span>
    </li>
  );
}

/**
 * One observer report: the media, what the observer said it was, and every
 * automated check in plain words. Checks inform the analyst; none of them
 * decides anything.
 */
export function ReportCard({
  report: r,
  n,
  incidentType,
}: {
  report: ReportSummary;
  n: number;
  incidentType: IncidentType;
}) {
  // Until the API sends v0.4 typeHint, fall back to the old classifier field.
  const suggestion =
    r.typeHint ??
    (r.classifier && {
      suggestedType: r.classifier.type,
      confidence: r.classifier.confidence,
      reason: r.classifier.reason,
    });
  // Shown only when it disagrees with the observer (PRD v0.4 §6.1).
  const hint = suggestion && suggestion.suggestedType !== r.observerType ? suggestion : null;
  const distance = r.distanceFromPlaceM;
  // Signed URLs expire, and blobs can be missing; say so instead of a broken icon.
  const [mediaFailed, setMediaFailed] = useState(false);

  const checks: { key: string; label: string; verdict: Verdict }[] = [];
  if (distance === null) checks.push({ key: "gps", label: t.noGps, verdict: "inconclusive" });
  else if (distance !== undefined) {
    checks.push({
      key: "gps",
      label: fill(t.gps, { distance: formatDistance(distance) }),
      verdict: distance > GPS_FLAG_M ? "flag" : "pass",
    });
  }
  for (const sig of r.liveness?.signals ?? []) {
    checks.push({ key: sig.name, label: t.signals[sig.name], verdict: sig.verdict });
  }

  return (
    <article
      aria-labelledby={`report-${r.id}`}
      className="@container rounded-xl border border-line bg-surface p-4"
      data-testid="report-card"
    >
      {/* Side by side only when the card itself is wide enough, whatever the window size. */}
      <div className="flex flex-col gap-4 @xl:flex-row">
        {r.mediaUrl ? (
          <div className="@xl:w-64 @xl:shrink-0 @3xl:w-80">
            {!mediaFailed && r.captureType === "photo" ? (
              // Signed, short-lived URL from blob storage; next/image would proxy and cache it.
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={r.mediaUrl}
                alt={fill(t.mediaAlt, { n })}
                className="aspect-[4/3] w-full rounded-lg bg-muted object-cover"
                onError={() => setMediaFailed(true)}
              />
            ) : !mediaFailed ? (
              // Raw evidence straight from an observer's phone: no captions exist for it.
              // eslint-disable-next-line jsx-a11y/media-has-caption
              <video
                src={r.mediaUrl}
                controls
                preload="metadata"
                onError={() => setMediaFailed(true)}
                className="aspect-[4/3] w-full rounded-lg bg-muted"
              />
            ) : (
              <div className="flex aspect-[4/3] w-full items-center justify-center rounded-lg bg-muted p-3 text-center text-sm text-ink-2">
                {t.mediaFailed}
              </div>
            )}
          </div>
        ) : null}

        <div className="flex min-w-0 flex-1 flex-col gap-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 id={`report-${r.id}`} className="font-semibold">
              {fill(t.report, { n })}{" "}
              <span className="font-normal text-ink-2">
                {r.captureType === "photo" ? t.photo : t.video}
              </span>
            </h3>
            <span className="text-sm text-ink-2 tabular-nums">
              {formatDateTime(r.capturedAt)}
              {!r.mediaUrl && <span className="block text-right">{t.noMedia}</span>}
            </span>
          </div>

          {/* Only worth a line when this observer chose a different type from the incident's. */}
          {r.observerType !== incidentType && (
            <p className="text-sm">
              <span className="text-ink-2">{t.observerSaid} </span>
              <span className="font-semibold">
                {r.observerType ? m.incidentTypes[r.observerType] : t.noObserverType}
              </span>
            </p>
          )}

          {r.status === "rejected" && (
            <div className="flex flex-col items-start gap-1.5">
              <StatusBadge kind="flag">{t.reportRejected}</StatusBadge>
              <p className="text-sm text-ink-2">{t.reportRejectedHelp}</p>
            </div>
          )}

          {r.duress && <StatusBadge kind="duress">{t.reportDuress}</StatusBadge>}

          {hint && (
            <aside className="rounded-lg border border-dashed border-line p-3 text-sm">
              <p className="text-sm font-semibold text-ink">{t.hintTitle}</p>
              <p className="mt-1">
                {fill(t.hint, {
                  type: m.incidentTypes[hint.suggestedType],
                  confidence: Math.round(hint.confidence * 100),
                })}
              </p>
              <p className="mt-1 text-ink-2">{hint.reason}</p>
            </aside>
          )}

          <Checks checks={checks} />
        </div>
      </div>
    </article>
  );
}

/**
 * Flags and "can't tell" are listed; passes fold into one line so the
 * analyst's eye lands on what needs judgement. Passes are one click away.
 */
function Checks({ checks }: { checks: { key: string; label: string; verdict: Verdict }[] }) {
  if (checks.length === 0) return null;
  const attention = checks.filter((c) => c.verdict !== "pass");
  const passed = checks.filter((c) => c.verdict === "pass");
  return (
    <div>
      <h4 className="sr-only">{t.checks}</h4>
      {attention.length > 0 && (
        <ul className="divide-y divide-line-soft">
          {attention.map((c) => (
            <Check key={c.key} label={c.label} verdict={c.verdict} />
          ))}
        </ul>
      )}
      {passed.length > 0 && (
        <details className="group mt-1 text-sm">
          <summary className="flex cursor-pointer items-center gap-2 py-1.5 text-ink-2 hover:text-ink">
            <StatusBadge kind="pass">
              {fill(attention.length ? t.somePassed : t.allPassed, {
                n: passed.length,
                total: checks.length,
              })}
            </StatusBadge>
            <span className="group-open:hidden">{t.showPassed}</span>
          </summary>
          <ul className="divide-y divide-line-soft">
            {passed.map((c) => (
              <Check key={c.key} label={c.label} verdict={c.verdict} />
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
