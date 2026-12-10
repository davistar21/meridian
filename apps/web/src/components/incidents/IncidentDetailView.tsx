"use client";

import type { IncidentDetail, ReviewDecision } from "@meridian/core";
import { ArrowLeftIcon } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Banner, StatusBadge } from "@/components/meridian";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiRequestError } from "@/lib/api/client";
import { api } from "@/lib/api/endpoints";
import { fill, formatDateTime, needsReview } from "@/lib/incidents/format";
import { getMessages } from "@/messages";
import { EvidencePanel } from "@/components/evidence/EvidencePanel";
import { ReportCard } from "./ReportCard";
import { BriefPanel } from "./BriefPanel";
import { ReviewForm } from "./ReviewForm";

const m = getMessages();
const t = m.incident;

type State =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "ready"; incident: IncidentDetail; mocked: boolean };

/**
 * One incident: what was reported, what the checks found, and the review.
 * The server decides what this role may see (exact location, media).
 */
export function IncidentDetailView({
  id,
  canReview,
  canBuildPack = false,
}: {
  id: string;
  canReview: boolean;
  canBuildPack?: boolean;
}) {
  const [state, setState] = useState<State>({ kind: "loading" });

  useEffect(() => {
    let current = true;
    api.incidents.get(id).then(
      (res) => current && setState({ kind: "ready", incident: res.data, mocked: res.mocked }),
      (err: unknown) =>
        current &&
        setState({
          kind: "error",
          message:
            err instanceof ApiRequestError && err.info.status === 404 ? t.notFound : t.loadFailed,
        }),
    );
    return () => {
      current = false;
    };
  }, [id]);

  return (
    <div className="flex flex-col gap-5">
      <Link
        href="/dashboard"
        className="inline-flex w-fit items-center gap-1.5 text-sm text-primary-700 hover:underline"
      >
        <ArrowLeftIcon aria-hidden="true" className="size-4" />
        {t.back}
      </Link>

      {state.kind === "loading" && (
        <div className="flex flex-col gap-3" aria-busy="true">
          <Skeleton className="h-9 w-80" />
          <Skeleton className="h-5 w-60" />
          <Skeleton className="h-56 w-full" />
        </div>
      )}
      {state.kind === "error" && <Banner tone="error">{state.message}</Banner>}
      {state.kind === "ready" && (
        <Ready
          incident={state.incident}
          mocked={state.mocked}
          canReview={canReview}
          canBuildPack={canBuildPack}
          onSaved={(incident) => setState({ kind: "ready", incident, mocked: state.mocked })}
        />
      )}
    </div>
  );
}

function Ready({
  incident: i,
  mocked,
  canReview,
  canBuildPack,
  onSaved,
}: {
  incident: IncidentDetail;
  mocked: boolean;
  canReview: boolean;
  canBuildPack: boolean;
  onSaved: (next: IncidentDetail) => void;
}) {
  const decisions = i.decisions ?? [];
  const since = i.reportsSinceReview ?? 0;

  return (
    <>
      <header className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {mocked && <StatusBadge kind="mock" />}
          {needsReview(i) ? (
            <Badge>{m.queue.needsReview}</Badge>
          ) : (
            i.latestReview && <Badge variant="outline">{m.outcomes[i.latestReview.outcome]}</Badge>
          )}
          {i.duress && <StatusBadge kind="duress" />}
          {i.multiWitness && <StatusBadge kind="multiWitness" />}
          {i.collusionFlag && <StatusBadge kind="flag">{m.queue.collusion}</StatusBadge>}
        </div>
        <h1 className="font-serif text-4xl font-semibold tracking-tight">
          {m.incidentTypes[i.type]} · {i.place?.name ?? m.queue.noPlace}
        </h1>
        <p className="text-base text-ink-2">
          {i.place && `${m.placeKinds[i.place.kind]} ${i.place.code} · `}
          {i.witnessCount === 1 ? t.oneWitness : fill(t.witnesses, { n: i.witnessCount })} ·{" "}
          {fill(t.firstReport, { time: formatDateTime(i.firstReportAt) })},{" "}
          {fill(t.lastReport, { time: formatDateTime(i.lastReportAt) })}
        </p>
        {i.location.precision === "exact" && (
          <p className="text-[13px] text-ink-2">{t.exactLocation}</p>
        )}
      </header>

      {i.latestReview && since > 0 && (
        <Banner tone="info" className="border-2 border-primary font-semibold">
          {fill(t.newReports, { n: since })}
        </Banner>
      )}

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_26rem]">
        <section aria-labelledby="reports-title" className="flex flex-col gap-3">
          <h2 id="reports-title" className="font-serif text-xl font-semibold">
            {t.reports}
          </h2>
          {i.reports.map((r, idx) => (
            <ReportCard key={r.id} report={r} n={idx + 1} incidentType={i.type} />
          ))}
        </section>

        <div className="flex flex-col gap-6">
          {canReview && <BriefPanel incidentId={i.id} type={i.type} />}
          {canBuildPack && <EvidencePanel incidentId={i.id} />}
          <div className="rounded-xl border border-line bg-surface p-5 shadow-sm">
            {canReview ? (
              <ReviewForm incident={i} onSaved={onSaved} />
            ) : (
              <p className="text-sm text-ink-2">{t.cannotReview}</p>
            )}
          </div>

          <section aria-labelledby="history-title" className="flex flex-col gap-2">
            <h2 id="history-title" className="font-serif text-xl font-semibold">
              {t.history}
            </h2>
            {decisions.length === 0 ? (
              <p className="text-sm text-ink-2">{t.noHistory}</p>
            ) : (
              <ol className="flex flex-col gap-2" data-testid="review-history">
                {[...decisions].reverse().map((d) => (
                  <HistoryItem key={d.at} decision={d} />
                ))}
              </ol>
            )}
          </section>
        </div>
      </div>
    </>
  );
}

function HistoryItem({ decision: d }: { decision: ReviewDecision }) {
  return (
    <li className="rounded-lg border border-line-soft bg-surface px-3 py-2 text-sm">
      <p className="font-semibold">
        {fill(t.reviewedBy, { outcome: m.outcomes[d.outcome], time: formatDateTime(d.at) })}
      </p>
      {!d.credible && <p>{t.notCredible}</p>}
      {d.correctedType && <p>{fill(t.typeChanged, { type: m.incidentTypes[d.correctedType] })}</p>}
      {d.escalatedTo && <p>{fill(t.sentTo, { to: d.escalatedTo })}</p>}
      {d.comment && <p className="text-ink-2">{d.comment}</p>}
    </li>
  );
}
