"use client";

import { ClaimVerdict, ReviewVoterClaimRequest, type VoterClaim } from "@meridian/core";
import { useEffect, useId, useState, type FormEvent } from "react";
import { Banner, ConfirmDialog, StatusBadge } from "@/components/meridian";
import { verdictKind } from "@/components/site/VoterAssistant";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api/endpoints";
import { fill, formatDateTime } from "@/lib/incidents/format";
import { getMessages } from "@/messages";

const m = getMessages();
const t = m.voterClaims;

/** Claims voters asked about, most asked first. A person settles each one here. */
export function VoterClaims({ canReview }: { canReview: boolean }) {
  const [claims, setClaims] = useState<VoterClaim[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const reload = () => setTick((n) => n + 1);

  useEffect(() => {
    let current = true;
    api.voter.claims().then(
      (res) => {
        if (!current) return;
        setClaims(res.data.items);
        setError(null);
      },
      () => current && setError(t.loadFailed),
    );
    return () => {
      current = false;
    };
  }, [tick]);

  return (
    <div className="flex flex-col gap-4">
      {error && <Banner tone="error">{error}</Banner>}
      {claims === null && !error && <Skeleton className="h-32 w-full" />}
      {claims?.length === 0 && <p className="text-ink-2">{t.empty}</p>}
      <ul className="flex flex-col gap-4">
        {claims?.map((c) => (
          <li key={c.id}>
            <ClaimCard claim={c} canReview={canReview} onChanged={reload} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function ClaimCard({
  claim: c,
  canReview,
  onChanged,
}: {
  claim: VoterClaim;
  canReview: boolean;
  onChanged: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    try {
      await api.voter.removeClaim(c.id);
      onChanged();
    } catch {
      setError(t.actionFailed);
    }
  }

  return (
    <article className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-5">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-ink-2">
        {c.review ? (
          <StatusBadge kind={verdictKind[c.review.verdict]}>
            {m.voter.verdict[c.review.verdict]}
          </StatusBadge>
        ) : (
          <StatusBadge kind="inconclusive">{t.waiting}</StatusBadge>
        )}
        <span className="tabular-nums">
          {c.timesSeen === 1 ? t.askedOnce : fill(t.asked, { n: c.timesSeen })}
        </span>
        <span className="tabular-nums">
          {fill(t.lastSeen, { time: formatDateTime(c.lastSeenAt) })}
        </span>
      </div>
      <p className="text-lg break-words">“{c.text}”</p>
      {c.review && <p className="text-ink-2">{c.review.explanation}</p>}
      {!c.review && c.suggestion && (
        <aside className="rounded-lg border border-dashed border-line p-3 text-sm">
          <p className="font-semibold">
            {fill(t.suggestion, { verdict: m.voter.verdict[c.suggestion.verdict].toLowerCase() })}
          </p>
          <p className="mt-1">{c.suggestion.explanation}</p>
        </aside>
      )}
      {error && <Banner tone="error">{error}</Banner>}
      {canReview && (
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
            {open ? t.cancel : c.review ? t.change : t.review}
          </Button>
          <ConfirmDialog
            title={t.removeTitle}
            body={t.removeBody}
            confirm={t.remove}
            cancel={t.cancel}
            onConfirm={() => void remove()}
          >
            <Button variant="ghost">{t.remove}</Button>
          </ConfirmDialog>
        </div>
      )}
      {open && (
        <ReviewForm
          claim={c}
          onSaved={() => {
            setOpen(false);
            onChanged();
          }}
        />
      )}
    </article>
  );
}

function ReviewForm({ claim: c, onSaved }: { claim: VoterClaim; onSaved: () => void }) {
  const id = useId();
  const start = c.review ?? c.suggestion;
  // A suggested verdict is shown above but never preselected: the person decides.
  const [verdict, setVerdict] = useState<ClaimVerdict | null>(c.review?.verdict ?? null);
  const [explanation, setExplanation] = useState(start?.explanation ?? "");
  const [clauses, setClauses] = useState((start?.clauses ?? []).join(", "));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!verdict) return setError(t.missingVerdict);
    const parsed = ReviewVoterClaimRequest.safeParse({
      verdict,
      explanation,
      clauses: clauses.split(/[\s,]+/).flatMap((n) => (n ? [Number(n)] : [])),
    });
    if (!parsed.success) {
      return setError(
        parsed.error.issues[0]?.path[0] === "clauses" ? t.missingClause : t.missingExplanation,
      );
    }
    setBusy(true);
    setError(null);
    try {
      await api.voter.reviewClaim(c.id, parsed.data);
      onSaved();
    } catch {
      setError(t.saveFailed);
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={onSubmit}
      className="flex flex-col gap-4 border-t border-line pt-4"
      aria-label={t.review}
      noValidate
    >
      <fieldset className="flex flex-wrap gap-x-6 gap-y-2">
        <legend className="mb-2 text-sm font-medium">{t.verdict}</legend>
        {ClaimVerdict.options.map((v) => (
          <label key={v} className="flex items-center gap-2">
            <input
              type="radio"
              className="size-4 accent-primary"
              name={`${id}-verdict`}
              checked={verdict === v}
              onChange={() => setVerdict(v)}
            />
            {t.options[v]}
          </label>
        ))}
      </fieldset>
      <Field>
        <FieldLabel htmlFor={`${id}-why`}>{t.explanation}</FieldLabel>
        <Textarea
          id={`${id}-why`}
          rows={3}
          maxLength={600}
          value={explanation}
          onChange={(e) => setExplanation(e.target.value)}
        />
      </Field>
      <Field>
        <FieldLabel htmlFor={`${id}-clauses`}>{t.clauses}</FieldLabel>
        <Input
          id={`${id}-clauses`}
          inputMode="numeric"
          className="max-w-40"
          value={clauses}
          onChange={(e) => setClauses(e.target.value)}
        />
      </Field>
      {c.related.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer py-1">{t.related}</summary>
          {c.related.map((s) => (
            <p key={s.clause} className="mt-2">
              <span className="font-medium">
                {fill(m.voter.clause, { clause: s.clause, heading: s.heading, page: s.page })}
              </span>
              <span className="block text-ink-2">{s.quote}</span>
            </p>
          ))}
        </details>
      )}
      {error && <FieldError>{error}</FieldError>}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={busy}>
          {t.save}
        </Button>
        <span className="text-sm text-ink-2">{t.publicNote}</span>
      </div>
    </form>
  );
}
