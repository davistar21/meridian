"use client";

import { b64urlDecode, sealIdentity } from "@meridian/core";
import { CheckIcon, LockKeyholeIcon } from "lucide-react";
import { useEffect, useId, useState, type FormEvent } from "react";
import { Banner, DatePicker, HashText } from "@/components/meridian";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { ApiRequestError } from "@/lib/api/client";
import { api } from "@/lib/api/endpoints";
import { fill, formatTime } from "@/lib/incidents/format";
import { readRoster, type RosterRow } from "@/lib/accreditation/roster";
import { enrolmentPayload, typedTickets } from "@/lib/observer/enrol";
import { cn } from "@/lib/utils";
import { getMessages } from "@/messages";
import { FilePicker } from "./FilePicker";
import { QrCode } from "./QrCode";
import { RosterPicker } from "./RosterPicker";
import { useOptions, type Option } from "./useOptions";

const t = getMessages().accreditation;

interface Ticket {
  wardId: string;
  wardName: string;
  code: string;
  issuerKeyId: string;
  expiresAt: string;
}

interface Issued {
  escrowId: string;
  electionDate: string;
  at: string;
  /** One single-use code per ward (ADR-004). */
  tickets: Ticket[];
}

const wardNames = (i: Issued) => {
  const [first, ...rest] = i.tickets.map((x) => x.wardName);
  return rest.length ? fill(t.issued.more, { first: first ?? "", n: rest.length }) : (first ?? "");
};

/**
 * The accreditation officer's desk: seal an observer's identity in this
 * browser (2-of-3 custodians), or pick them from an imported roster, then
 * issue single-use enrolment codes for their wards on one election day.
 */
export function AccreditationDesk() {
  const [escrowId, setEscrowId] = useState<string | null>(null);
  const [current, setCurrent] = useState<Issued | null>(null);
  const [issued, setIssued] = useState<Issued[]>([]);
  const [roster, setRoster] = useState<{ name: string; rows: RosterRow[] } | null>(null);
  // Remounts both forms for the next observer, so nothing from the last one lingers.
  const [round, setRound] = useState(0);

  function next() {
    setEscrowId(null);
    setCurrent(null);
    setRound((n) => n + 1);
  }

  const step = current ? 3 : escrowId ? 2 : 1;

  return (
    <div className="flex flex-col gap-6">
      <Steps current={step} />
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="flex min-w-0 flex-col gap-4">
          {current ? (
            <CodeCard
              issued={current}
              onNext={next}
              onRenewed={(i) => {
                setCurrent(i);
                setIssued((list) => [i, ...list.filter((x) => x.at !== current.at)]);
              }}
            />
          ) : (
            <>
              {roster && !escrowId ? (
                <RosterPicker
                  roster={roster}
                  onPick={setEscrowId}
                  onCancel={() => setRoster(null)}
                />
              ) : (
                <RegisterForm
                  key={`r${round}`}
                  escrowId={escrowId}
                  onRegistered={setEscrowId}
                  onRoster={setRoster}
                />
              )}
              {escrowId && (
                <DeployForm
                  key={`d${round}`}
                  escrowId={escrowId}
                  disabled={false}
                  onIssued={(i) => {
                    setCurrent(i);
                    setIssued((list) => [i, ...list]);
                  }}
                />
              )}
            </>
          )}
        </div>

        <aside className="flex flex-col gap-4 xl:sticky xl:top-6">
          <section
            aria-labelledby="issued-title"
            className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-5"
          >
            <div className="flex items-baseline justify-between gap-3">
              <h2 id="issued-title" className="font-serif text-lg font-semibold">
                {t.issued.title}
              </h2>
              <span className="text-sm text-ink-2 tabular-nums">{issued.length}</span>
            </div>
            {issued.length === 0 ? (
              <p className="text-sm text-ink-2">{t.issued.none}</p>
            ) : (
              <ul className="-mx-2 flex flex-col text-sm" data-testid="issued-list">
                {issued.map((i) => (
                  <li key={i.at} className="flex flex-col rounded-lg px-2 py-2">
                    <span className="truncate font-medium">{wardNames(i)}</span>
                    <span className="text-ink-2 tabular-nums">
                      {fill(t.issued.row, {
                        date: new Date(`${i.electionDate}T12:00:00`).toLocaleDateString("en-GB", {
                          day: "numeric",
                          month: "short",
                        }),
                        time: formatTime(i.at),
                      })}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section aria-labelledby="privacy-title" className="flex flex-col gap-2 px-1">
            <h2 id="privacy-title" className="flex items-center gap-2 text-sm font-semibold">
              <LockKeyholeIcon aria-hidden className="size-4 text-ink-2" />
              {t.privacy.title}
            </h2>
            <p className="text-sm text-pretty text-ink-2">{t.privacy.body}</p>
            {process.env.NODE_ENV !== "production" && (
              <p className="text-xs text-ink-3">{t.sampleOnly}</p>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}

/** Where the officer is in the three steps. A real sequence, so it keeps its numbers. */
function Steps({ current }: { current: 1 | 2 | 3 }) {
  const steps = [t.steps.register, t.steps.deploy, t.steps.code];
  return (
    <ol className="flex items-center gap-2 sm:gap-3" aria-label={t.steps.label}>
      {steps.map((label, index) => {
        const n = index + 1;
        const state = n < current ? "done" : n === current ? "current" : "next";
        return (
          <li
            key={label}
            aria-current={state === "current" ? "step" : undefined}
            className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3"
          >
            <span
              className={cn(
                "grid size-7 shrink-0 place-items-center rounded-full text-sm font-semibold tabular-nums transition-colors duration-200",
                state === "done" && "bg-primary-100 text-primary-700",
                state === "current" && "bg-primary text-white",
                state === "next" && "border border-line bg-surface text-ink-3",
              )}
            >
              {state === "done" ? <CheckIcon aria-hidden className="size-4" /> : n}
            </span>
            <span
              className={cn(
                "truncate text-sm",
                state === "current" ? "font-semibold text-ink" : "text-ink-2",
                state !== "current" && "max-sm:sr-only",
              )}
            >
              {label}
              {state === "done" && <span className="sr-only"> ({t.steps.done})</span>}
            </span>
            {n < steps.length && <span aria-hidden className="h-px min-w-4 flex-1 bg-line" />}
          </li>
        );
      })}
    </ol>
  );
}

function RegisterForm({
  escrowId,
  onRegistered,
  onRoster,
}: {
  escrowId: string | null;
  onRegistered: (id: string) => void;
  onRoster: (roster: { name: string; rows: RosterRow[] }) => void;
}) {
  const [rosterFailure, setRosterFailure] = useState<string | null>(null);

  async function openRoster(file: File) {
    setRosterFailure(null);
    const roster = readRoster(await file.text().catch(() => ""));
    const rows = typeof roster === "string" ? [] : roster.rows.filter((r) => r.escrowRecord);
    if (rows.length === 0) return setRosterFailure(t.fromRoster.unreadable);
    onRoster({ name: file.name, rows });
  }
  const id = useId();
  const [fields, setFields] = useState({ fullName: "", phone: "", organisation: "" });
  const [missing, setMissing] = useState<Set<string>>(new Set());
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const done = escrowId !== null;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (pending || done) return;
    const empty = new Set(
      Object.entries(fields)
        .filter(([, v]) => !v.trim())
        .map(([k]) => k),
    );
    setMissing(empty);
    if (empty.size > 0) return;

    setPending(true);
    setFailure(null);
    try {
      const keys = (await api.custodianKeys.list()).data.items;
      if (keys.length !== 3) throw new Error("custodians");
      const escrow = await sealIdentity(
        {
          fullName: fields.fullName.trim(),
          phone: fields.phone.trim(),
          organisation: fields.organisation.trim(),
        },
        keys.map((k) => ({ ...k, publicKeySpki: b64urlDecode(k.publicKeySpki) })),
      );
      const res = await api.observers.register({ escrow });
      // The identity now exists only as ciphertext; clear it from this screen.
      setFields({ fullName: "", phone: "", organisation: "" });
      onRegistered(res.data.escrowId);
    } catch (err) {
      setFailure(
        err instanceof Error && err.message === "custodians"
          ? t.register.noCustodians
          : err instanceof ApiRequestError && err.info.code === "forbidden"
            ? t.register.forbidden
            : t.register.failed,
      );
    } finally {
      setPending(false);
    }
  }

  const field = (key: keyof typeof fields, label: string, type = "text") => (
    <Field data-invalid={missing.has(key) ? true : undefined}>
      <FieldLabel htmlFor={`${id}-${key}`}>{label}</FieldLabel>
      <Input
        id={`${id}-${key}`}
        type={type}
        inputMode={type === "tel" ? "tel" : undefined}
        autoComplete="off"
        disabled={done}
        value={fields[key]}
        onChange={(e) => setFields((f) => ({ ...f, [key]: e.target.value }))}
        aria-invalid={missing.has(key) ? true : undefined}
      />
      {missing.has(key) && <FieldError>{t.register.required}</FieldError>}
    </Field>
  );

  if (done) {
    return (
      <section
        aria-label={t.register.title}
        className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-5 xl:flex-row xl:items-center xl:gap-5"
        data-testid="registered"
      >
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-primary-50 text-primary-700">
          <LockKeyholeIcon aria-hidden className="size-5" />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <p className="font-semibold">{t.register.sealedTitle}</p>
          <p className="text-sm text-pretty text-ink-2">{t.register.sealed}</p>
        </div>
        <div className="xl:w-64 xl:shrink-0">
          <HashText label={t.register.record} value={escrowId} />
        </div>
      </section>
    );
  }

  return (
    <form
      onSubmit={onSubmit}
      noValidate
      className="flex flex-col gap-5 rounded-xl border border-line bg-surface p-5 sm:p-6"
    >
      <div className="flex flex-col gap-1">
        <h2 className="font-serif text-xl font-semibold">{t.register.title}</h2>
        <p className="text-sm text-pretty text-ink-2">{t.register.help}</p>
      </div>
      {failure && <Banner tone="error">{failure}</Banner>}
      <FieldGroup className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">{field("fullName", t.register.fullName)}</div>
        {field("phone", t.register.phone, "tel")}
        {field("organisation", t.register.organisation)}
      </FieldGroup>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <Button type="submit" disabled={pending} size="lg">
          {pending && <Spinner />}
          {pending ? t.register.submitting : t.register.submit}
        </Button>
        <FilePicker
          accept=".csv,text/csv"
          label={t.fromRoster.open}
          variant="ghost"
          onFile={(f) => void openRoster(f)}
        />
      </div>
      {rosterFailure ? (
        <FieldError>{rosterFailure}</FieldError>
      ) : (
        <p className="text-xs text-ink-3">{t.fromRoster.openHelp}</p>
      )}
    </form>
  );
}

const MAX_WARDS = 12;

function DeployForm({
  escrowId,
  disabled,
  onIssued,
}: {
  escrowId: string;
  disabled: boolean;
  onIssued: (i: Issued) => void;
}) {
  const id = useId();
  const [stateId, setStateId] = useState("");
  const [lgaId, setLgaId] = useState("");
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  // Today in Nigeria: the server rejects reports filmed outside the election
  // window, so a same-day rehearsal needs today's date.
  const [today] = useState(() =>
    new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos" }).format(new Date()),
  );
  const [date, setDate] = useState(today);
  const [invalid, setInvalid] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const states = useOptions(async () => (await api.geo.states()).data.items, []);
  const lgas = useOptions(stateId ? async () => (await api.geo.lgas(stateId)).data.items : null, [
    stateId,
  ]);
  const wards = useOptions(lgaId ? async () => (await api.geo.wards(lgaId)).data.items : null, [
    lgaId,
  ]);

  function toggle(wardId: string, on: boolean) {
    setChosen((set) => {
      const next = new Set(set);
      if (on) next.add(wardId);
      else next.delete(wardId);
      return next;
    });
  }
  const all = wards.items.length > 0 && wards.items.every((w) => chosen.has(w.id));

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (pending || disabled) return;
    const problem =
      chosen.size === 0 || !/^\d{4}-\d{2}-\d{2}$/.test(date)
        ? t.deploy.required
        : chosen.size > MAX_WARDS
          ? fill(t.deploy.tooMany, { max: MAX_WARDS })
          : null;
    setInvalid(problem);
    if (problem) return;

    setPending(true);
    setFailure(null);
    try {
      const tickets: Ticket[] = [];
      // One code per ward, in the order they're listed.
      for (const ward of wards.items.filter((w) => chosen.has(w.id))) {
        const res = (await api.enrolment.create({ escrowId, wardId: ward.id, electionDate: date }))
          .data;
        tickets.push({ ...res, wardId: ward.id, wardName: ward.name });
      }
      onIssued({ escrowId, electionDate: date, at: new Date().toISOString(), tickets });
    } catch (err) {
      setFailure(
        err instanceof ApiRequestError && err.info.status === 409
          ? t.deploy.conflict
          : t.deploy.failed,
      );
    } finally {
      setPending(false);
    }
  }

  const select = (
    key: string,
    label: string,
    value: string,
    options: Option[],
    onChange: (v: string) => void,
    off: boolean,
  ) => (
    <Field>
      <FieldLabel htmlFor={`${id}-${key}`}>{label}</FieldLabel>
      <Select value={value} onValueChange={onChange} disabled={off || disabled}>
        <SelectTrigger id={`${id}-${key}`} className="w-full">
          <SelectValue placeholder={t.deploy.choose} />
        </SelectTrigger>
        <SelectContent position="popper">
          {options.map((o) => (
            <SelectItem key={o.id} value={o.id}>
              {o.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  );

  return (
    <form
      onSubmit={onSubmit}
      noValidate
      className="flex flex-col gap-5 rounded-xl border border-line bg-surface p-5 sm:p-6"
    >
      <div className="flex flex-col gap-1">
        <h2 className="font-serif text-xl font-semibold">{t.deploy.title}</h2>
        <p className="text-sm text-pretty text-ink-2">{t.deploy.help}</p>
      </div>
      {failure && <Banner tone="error">{failure}</Banner>}
      {(states.failed || lgas.failed || wards.failed) && (
        <Banner tone="error">{t.deploy.geoFailed}</Banner>
      )}
      <FieldGroup className="grid gap-4 sm:grid-cols-2">
        {select(
          "state",
          t.deploy.state,
          stateId,
          states.items,
          (v) => {
            setStateId(v);
            setLgaId("");
            setChosen(new Set());
          },
          false,
        )}
        {select(
          "lga",
          t.deploy.lga,
          lgaId,
          lgas.items,
          (v) => {
            setLgaId(v);
            setChosen(new Set());
          },
          !stateId,
        )}
        {lgaId && wards.items.length > 0 && (
          <fieldset className="flex flex-col gap-3 sm:col-span-2">
            <div className="flex items-baseline justify-between gap-3">
              <legend className="text-sm font-medium">{t.deploy.wards}</legend>
              <span className="text-sm text-ink-2 tabular-nums" aria-live="polite">
                {fill(t.deploy.chosen, { n: chosen.size, max: MAX_WARDS })}
              </span>
            </div>
            <label className="flex items-center gap-3 text-sm font-medium">
              <Checkbox
                checked={all}
                disabled={disabled}
                onCheckedChange={(on) =>
                  setChosen(on === true ? new Set(wards.items.map((w) => w.id)) : new Set())
                }
              />
              {t.deploy.allWards}
            </label>
            <ul className="grid max-h-64 gap-x-4 gap-y-2 overflow-y-auto rounded-lg border border-line p-3 sm:grid-cols-2">
              {wards.items.map((w) => (
                <li key={w.id}>
                  <label className="flex items-center gap-3 text-sm">
                    <Checkbox
                      checked={chosen.has(w.id)}
                      disabled={disabled}
                      onCheckedChange={(on) => toggle(w.id, on === true)}
                    />
                    {w.name}
                  </label>
                </li>
              ))}
            </ul>
          </fieldset>
        )}
        <Field>
          <FieldLabel htmlFor={`${id}-date`}>{t.deploy.date}</FieldLabel>
          <DatePicker
            id={`${id}-date`}
            value={date}
            min={today}
            disabled={disabled}
            onChange={setDate}
          />
        </Field>
        {invalid && <FieldError className="sm:col-span-2">{invalid}</FieldError>}
      </FieldGroup>
      <Button type="submit" disabled={pending || disabled} size="lg" className="self-start">
        {pending && <Spinner />}
        {pending ? t.deploy.submitting : t.deploy.submit}
      </Button>
    </form>
  );
}

function useNow(intervalMs: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
  return now;
}

function CodeCard({
  issued,
  onNext,
  onRenewed,
}: {
  issued: Issued;
  onNext: () => void;
  onRenewed: (i: Issued) => void;
}) {
  const now = useNow(1_000);
  const [copied, setCopied] = useState(false);
  const [renewing, setRenewing] = useState(false);
  const [renewFailed, setRenewFailed] = useState(false);

  // Same observer, ward and day: the server swaps in a fresh code and the old one stops working.
  async function renew() {
    setRenewing(true);
    setRenewFailed(false);
    try {
      const { escrowId, electionDate } = issued;
      const tickets: Ticket[] = [];
      for (const ticket of issued.tickets) {
        const res = (await api.enrolment.create({ escrowId, wardId: ticket.wardId, electionDate }))
          .data;
        tickets.push({ ...ticket, ...res });
      }
      setCopied(false);
      onRenewed({ ...issued, tickets, at: new Date().toISOString() });
    } catch {
      setRenewFailed(true);
    } finally {
      setRenewing(false);
    }
  }
  const expiresAt = Math.min(...issued.tickets.map((x) => Date.parse(x.expiresAt)));
  const left = Math.max(0, expiresAt - now);
  const expired = left === 0;
  const mmss = `${Math.floor(left / 60_000)}:${String(Math.floor((left % 60_000) / 1000)).padStart(2, "0")}`;
  const typed = typedTickets(issued.tickets);

  return (
    <section
      aria-labelledby="code-title"
      className="flex flex-col items-center gap-5 rounded-xl border border-line bg-surface p-5 sm:p-8"
      data-testid="code-card"
    >
      <div className="flex flex-col gap-1 self-stretch">
        <h2 id="code-title" className="font-serif text-xl font-semibold">
          {t.code.title}
        </h2>
        <p className="text-sm text-ink-2">{t.code.help}</p>
        {issued.tickets.length > 1 && (
          <p className="text-sm font-medium">{issued.tickets.map((x) => x.wardName).join(", ")}</p>
        )}
      </div>
      <div className={expired ? "opacity-20" : undefined}>
        <QrCode value={enrolmentPayload(issued.tickets)} label={t.code.qrLabel} size={320} />
      </div>
      <p className="font-serif text-2xl font-semibold tabular-nums" aria-live="polite">
        {expired ? t.code.expired : fill(t.code.expiresIn, { time: mmss })}
      </p>
      <div className="flex w-full flex-col gap-1">
        <p className="text-sm text-ink-2">{t.code.typed}</p>
        <div className="flex items-center gap-2">
          <code
            className="flex-1 rounded-lg bg-muted px-3 py-2 font-mono text-sm break-all"
            data-testid="typed-code"
          >
            {typed}
          </code>
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              void navigator.clipboard?.writeText(typed).then(
                () => setCopied(true),
                () => undefined,
              )
            }
          >
            {copied ? t.code.copied : t.code.copy}
          </Button>
        </div>
      </div>
      {renewFailed && (
        <div className="self-stretch">
          <Banner tone="error">{t.code.renewFailed}</Banner>
        </div>
      )}
      <div className="flex w-full flex-col gap-2 sm:flex-row">
        <Button
          onClick={() => void renew()}
          disabled={renewing}
          size="lg"
          variant={expired ? "default" : "outline"}
          className="sm:flex-1"
        >
          {renewing && <Spinner />}
          {t.code.renew}
        </Button>
        <Button
          onClick={onNext}
          size="lg"
          variant={expired ? "outline" : "default"}
          className="sm:flex-1"
        >
          {t.code.next}
        </Button>
      </div>
      <p className="self-start text-xs text-ink-3">{t.code.renewNote}</p>
    </section>
  );
}
