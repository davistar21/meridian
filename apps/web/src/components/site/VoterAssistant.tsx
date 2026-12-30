"use client";

import type {
  AskResponse,
  CheckClaimResponse,
  ClaimVerdict,
  VoterLanguage,
  VoterSource,
  VoterTranslation,
} from "@meridian/core";
import { useId, useState, type FormEvent } from "react";
import { Banner, StatusBadge, type StatusKind } from "@/components/meridian";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { ApiRequestError } from "@/lib/api/client";
import { api } from "@/lib/api/endpoints";
import { fill } from "@/lib/incidents/format";
import { getMessages, LOCALE_NAMES } from "@/messages";

const t = getMessages().voter;

type Mode = "ask" | "check";
type Result = { mode: "ask"; data: AskResponse } | { mode: "check"; data: CheckClaimResponse };

export const verdictKind: Record<ClaimVerdict, StatusKind> = {
  supported: "pass",
  false: "flag",
  unverified: "inconclusive",
};

/** Ask how voting works, or check something you were sent. No sign-in, nothing about you kept. */
export function VoterAssistant({ languages }: { languages: readonly VoterLanguage[] }) {
  const id = useId();
  const [mode, setMode] = useState<Mode>("ask");
  const [text, setText] = useState("");
  const [language, setLanguage] = useState<VoterLanguage>("en");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);

  async function send(value: string) {
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const body = { text: value, language };
      setResult(
        mode === "ask"
          ? { mode, data: (await api.voter.ask(body)).data }
          : { mode, data: (await api.voter.check(body)).data },
      );
    } catch (err) {
      setError(err instanceof ApiRequestError && err.isOffline ? t.offline : t.failed);
    } finally {
      setBusy(false);
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const value = text.trim();
    if (value.length < 3) return setError(t.tooShort);
    void send(value);
  }

  return (
    <div className="flex flex-col gap-6">
      <Tabs
        value={mode}
        onValueChange={(v) => {
          setMode(v as Mode);
          setResult(null);
          setError(null);
        }}
      >
        <TabsList>
          <TabsTrigger value="ask">{t.ask.tab}</TabsTrigger>
          <TabsTrigger value="check">{t.check.tab}</TabsTrigger>
        </TabsList>
      </Tabs>

      <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
        <Field>
          <FieldLabel htmlFor={`${id}-text`}>{t[mode].label}</FieldLabel>
          <Textarea
            id={`${id}-text`}
            value={text}
            maxLength={500}
            rows={3}
            placeholder={t[mode].placeholder}
            aria-describedby={`${id}-hint`}
            onChange={(e) => setText(e.target.value)}
          />
          <FieldDescription id={`${id}-hint`}>{t[mode].hint}</FieldDescription>
        </Field>
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" disabled={busy}>
            {busy && <Spinner />}
            {t[mode].submit}
          </Button>
          {languages.length > 1 && (
            <div className="flex items-center gap-2 text-sm">
              <label htmlFor={`${id}-language`}>{t.language}</label>
              <Select value={language} onValueChange={(v) => setLanguage(v as VoterLanguage)}>
                <SelectTrigger id={`${id}-language`} className="h-10 min-w-40">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent position="popper">
                  {languages.map((l) => (
                    <SelectItem key={l} value={l}>
                      {LOCALE_NAMES[l]}
                      {l === "en" ? "" : ` (${t.beta})`}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
        </div>
      </form>

      {mode === "ask" && !result && !busy && (
        <ul className="flex flex-wrap gap-2" aria-label={t.ask.examplesLabel}>
          {t.ask.examples.map((q) => (
            <li key={q}>
              <button
                type="button"
                className="rounded-full border border-line bg-surface px-3 py-2 text-left text-sm hover:bg-line-soft"
                onClick={() => {
                  setText(q);
                  void send(q);
                }}
              >
                {q}
              </button>
            </li>
          ))}
        </ul>
      )}

      <div aria-live="polite" className="flex flex-col gap-4">
        {error && <Banner tone="error">{error}</Banner>}
        {result?.mode === "ask" && <Answer data={result.data} />}
        {result?.mode === "check" && <Verdict data={result.data} />}
      </div>
    </div>
  );
}

const card = "flex flex-col gap-4 rounded-xl border border-line bg-surface p-5";

function Answer({ data }: { data: AskResponse }) {
  if (data.outcome !== "answered" || !data.text) {
    return (
      <Banner tone="info" title={t.ask[data.outcome === "refused" ? "refusedTitle" : "noneTitle"]}>
        {data.outcome === "refused" ? t.ask.refused : t.ask.none}
      </Banner>
    );
  }
  return (
    <article className={card} data-testid="voter-answer">
      <Wording text={data.text} translation={data.translation} />
      <p className="text-sm text-ink-2">{data.ai ? t.wordedByAi : t.wordedByUs}</p>
      <Sources sources={data.sources} title={t.source} />
    </article>
  );
}

function Verdict({ data }: { data: CheckClaimResponse }) {
  const settled = data.decidedBy !== "nobody";
  return (
    <article className={card} data-testid="voter-verdict">
      <div className="flex flex-wrap items-center gap-3">
        <StatusBadge kind={verdictKind[data.verdict]}>
          {data.decidedBy === "ai" ? t.aiVerdict[data.verdict] : t.verdict[data.verdict]}
        </StatusBadge>
        <span className="text-sm text-ink-2">{t.decidedBy[data.decidedBy]}</span>
      </div>
      {data.explanation ? (
        <Wording text={data.explanation} translation={data.translation} />
      ) : (
        <p>{t.check.unverified}</p>
      )}
      {data.similar && (
        <p className="text-sm">
          {fill(t.check.similar, {
            claim: data.similar.text,
            verdict: t.verdict[data.similar.verdict].toLowerCase(),
          })}
        </p>
      )}
      <Sources sources={data.sources} title={settled ? t.source : t.check.related} />
    </article>
  );
}

/** The translation first when there is one, always with the English beside it. */
function Wording({ text, translation }: { text: string; translation: VoterTranslation | null }) {
  if (!translation) return <p className="text-lg leading-relaxed">{text}</p>;
  return (
    <div className="flex flex-col gap-3">
      <p className="text-lg leading-relaxed" lang={translation.language}>
        {translation.text}
      </p>
      <p className="text-sm text-ink-2">
        {fill(t.machineTranslated, { language: LOCALE_NAMES[translation.language] })}
      </p>
      <p>
        <span className="font-semibold">{t.englishLabel}</span> {text}
      </p>
    </div>
  );
}

function Sources({ sources, title }: { sources: VoterSource[]; title: string }) {
  if (sources.length === 0) return null;
  return (
    <section className="flex flex-col gap-3 border-t border-line pt-4">
      <h2 className="text-sm font-semibold">{title}</h2>
      {sources.map((s) => (
        <figure key={s.clause} className="flex flex-col gap-1.5">
          <figcaption className="text-sm font-medium">
            {fill(t.clause, { clause: s.clause, heading: s.heading, page: s.page })}
          </figcaption>
          <blockquote className="border-l-2 border-line pl-3 text-sm text-ink-2">
            {s.quote}
          </blockquote>
        </figure>
      ))}
      <p className="text-xs text-ink-2">
        {t.document}{" "}
        <a
          className="text-primary-700 underline"
          href="https://www.inecnigeria.org/documents/guidelines/REGULATIONS-AND-GUIDELINES-FOR-2026.pdf"
          rel="noreferrer"
          target="_blank"
        >
          {t.openDocument}
        </a>
      </p>
    </section>
  );
}
