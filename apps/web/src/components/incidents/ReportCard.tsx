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
      <span className="text-sm">{label}</span>
      <StatusBadge kind={verdictKind[verdict]}>{t.verdicts[verdict]}</StatusBadge>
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

  return (
    <article
      aria-labelledby={`report-${r.id}`}
      className="flex flex-col gap-4 rounded-xl border border-line bg-surface p-4 sm:flex-row"
      data-testid="report-card"
    >
      <div className="sm:w-64 sm:shrink-0">
        {r.mediaUrl && !mediaFailed && r.captureType === "photo" ? (
          // Signed, short-lived URL from blob storage; next/image would proxy and cache it.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={r.mediaUrl}
            alt={fill(t.mediaAlt, { n })}
            className="aspect-[4/3] w-full rounded-lg bg-muted object-cover"
            onError={() => setMediaFailed(true)}
          />
        ) : r.mediaUrl && !mediaFailed ? (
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
          <div className="flex aspect-[4/3] w-full items-center justify-center rounded-lg bg-muted text-sm text-ink-2">
            {mediaFailed ? t.mediaFailed : t.noMedia}
          </div>
        )}
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 id={`report-${r.id}`} className="font-semibold">
            {fill(t.report, { n })} · {r.captureType === "photo" ? t.photo : t.video}
          </h3>
          <span className="text-sm text-ink-2 tabular-nums">{formatDateTime(r.capturedAt)}</span>
        </div>

        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
          <dt className="text-ink-2">{t.observerSaid}</dt>
          <dd className={r.observerType && r.observerType !== incidentType ? "font-semibold" : ""}>
            {r.observerType ? m.incidentTypes[r.observerType] : t.noObserverType}
          </dd>
        </dl>

        {r.duress && <StatusBadge kind="duress">{t.reportDuress}</StatusBadge>}

        {hint && (
          <aside className="rounded-lg border border-dashed border-line p-3 text-sm">
            <p className="text-xs font-semibold tracking-wide text-ink-2 uppercase">
              {t.hintTitle}
            </p>
            <p className="mt-1">
              {fill(t.hint, {
                type: m.incidentTypes[hint.suggestedType],
                confidence: Math.round(hint.confidence * 100),
              })}
            </p>
            <p className="mt-1 text-ink-2">{hint.reason}</p>
          </aside>
        )}

        <div>
          <h4 className="text-xs font-semibold tracking-wide text-ink-2 uppercase">{t.checks}</h4>
          <ul className="divide-y divide-line-soft">
            {distance === undefined ? null : distance === null ? (
              <Check label={t.noGps} verdict="inconclusive" />
            ) : (
              <Check
                label={fill(t.gps, { distance: formatDistance(distance) })}
                verdict={distance > GPS_FLAG_M ? "flag" : "pass"}
              />
            )}
            {r.liveness?.signals.map((s) => (
              <Check key={s.name} label={t.signals[s.name]} verdict={s.verdict} />
            ))}
          </ul>
        </div>
      </div>
    </article>
  );
}
