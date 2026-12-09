"use client";

import type { IncidentBrief, IncidentType } from "@meridian/core";
import { SparklesIcon } from "lucide-react";
import { useId, useState } from "react";
import { Banner } from "@/components/meridian";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { ApiRequestError } from "@/lib/api/client";
import { api } from "@/lib/api/endpoints";
import { fill } from "@/lib/incidents/format";
import { getMessages } from "@/messages";

const m = getMessages();
const t = m.brief;

/**
 * The incident-brief assistant (on request, never automatic). It reads; the
 * analyst decides. Every point says where it came from, and the steps the
 * assistant took are listed so its work can be checked.
 */
export function BriefPanel({ incidentId, type }: { incidentId: string; type: IncidentType }) {
  const id = useId();
  const [brief, setBrief] = useState<IncidentBrief | null>(null);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  async function draft() {
    setPending(true);
    setFailure(null);
    try {
      setBrief((await api.incidents.brief(incidentId)).data);
    } catch (err) {
      setFailure(
        err instanceof ApiRequestError && err.info.code === "rate_limited" ? t.busy : t.failed,
      );
    } finally {
      setPending(false);
    }
  }

  const a = brief?.typeAssessment;
  return (
    <section
      aria-labelledby={`${id}-title`}
      aria-busy={pending}
      className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-4"
      data-testid="brief-panel"
    >
      <h2 id={`${id}-title`} className="flex items-center gap-2 font-serif text-xl font-semibold">
        <SparklesIcon aria-hidden className="size-4" />
        {t.title}
      </h2>
      {!brief && <p className="text-sm text-ink-2">{t.intro}</p>}
      {failure && <Banner tone="error">{failure}</Banner>}
      {pending && (
        <p className="flex items-center gap-2 text-sm text-ink-2" role="status">
          <Spinner /> {t.drafting}
        </p>
      )}

      {brief && a && (
        <div className="flex flex-col gap-3 text-sm">
          <Banner tone="info">
            {brief.provider === "mock" ? t.practice : fill(t.warning, { model: brief.model })}
          </Banner>
          <p>{brief.summary}</p>
          <p>
            <span className="font-medium">
              {a.fitsType
                ? fill(t.fits, { type: m.incidentTypes[type] })
                : a.suggestedType
                  ? fill(t.doesNotFit, { type: m.incidentTypes[a.suggestedType] })
                  : fill(t.doesNotFitNoType, { type: m.incidentTypes[type] })}
            </span>{" "}
            <span className="text-ink-2">{a.why}</span>
          </p>

          <div>
            <h3 className="text-xs font-semibold tracking-wide text-ink-2 uppercase">{t.points}</h3>
            <ul className="mt-1 flex list-disc flex-col gap-1 pl-5">
              {brief.points.map((p, k) => (
                <li key={k}>
                  {p.text} <span className="text-xs text-ink-2">({t.basis[p.basis]})</span>
                </li>
              ))}
            </ul>
          </div>

          {brief.openQuestions.length > 0 && (
            <div>
              <h3 className="text-xs font-semibold tracking-wide text-ink-2 uppercase">
                {t.questions}
              </h3>
              <ul className="mt-1 flex list-disc flex-col gap-1 pl-5">
                {brief.openQuestions.map((q, k) => (
                  <li key={k}>{q}</li>
                ))}
              </ul>
            </div>
          )}

          <details className="text-ink-2">
            <summary className="cursor-pointer hover:text-ink">
              {fill(t.steps, { n: brief.steps.length })}
            </summary>
            <ol className="mt-1 flex list-decimal flex-col gap-1 pl-5">
              {brief.steps.map((s, k) => (
                <li key={k}>
                  {s.asked}: <span className="text-ink">{s.found}</span>
                </li>
              ))}
            </ol>
          </details>
        </div>
      )}

      <Button
        type="button"
        variant={brief ? "outline" : "default"}
        onClick={() => void draft()}
        disabled={pending}
        className="w-full sm:w-auto"
      >
        {pending && <Spinner />}
        {brief ? t.redraft : t.draft}
      </Button>
    </section>
  );
}
