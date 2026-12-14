"use client";

import type {
  EnrolmentRequestView,
  EnrolmentSessionDetail,
  EnrolmentSessionSummary,
} from "@meridian/core";
import { ArrowLeftIcon, CheckIcon, XIcon } from "lucide-react";
import { useCallback, useEffect, useId, useState, type FormEvent } from "react";
import { Banner, DatePicker } from "@/components/meridian";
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
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { api } from "@/lib/api/endpoints";
import { fill, formatTime } from "@/lib/incidents/format";
import { sessionPayload } from "@/lib/observer/enrol";
import { cn } from "@/lib/utils";
import { getMessages } from "@/messages";
import { QrCode } from "./QrCode";
import { useOptions, type Option } from "./useOptions";

const t = getMessages().accreditation;
const g = t.group;
const POLL_MS = 2000;

/**
 * Group enrolment (ADR-004): open a session for one ward and day, show a code
 * that changes every minute, and approve people by the number on their phone.
 */
export function GroupSession() {
  const [openId, setOpenId] = useState<string | null>(null);
  if (openId) return <SessionScreen id={openId} onBack={() => setOpenId(null)} />;
  return (
    <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_20rem]">
      <NewSessionForm onOpened={setOpenId} />
      <RecentSessions onShow={setOpenId} />
    </div>
  );
}

function NewSessionForm({ onOpened }: { onOpened: (id: string) => void }) {
  const id = useId();
  const [stateId, setStateId] = useState("");
  const [lgaId, setLgaId] = useState("");
  const [wardId, setWardId] = useState("");
  const [today] = useState(() =>
    new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos" }).format(new Date()),
  );
  const [date, setDate] = useState(today);
  const [cap, setCap] = useState("50");
  const [minutes, setMinutes] = useState("60");
  const [invalid, setInvalid] = useState<Set<string>>(new Set());
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const states = useOptions(async () => (await api.geo.states()).data.items, []);
  const lgas = useOptions(stateId ? async () => (await api.geo.lgas(stateId)).data.items : null, [
    stateId,
  ]);
  const wards = useOptions(lgaId ? async () => (await api.geo.wards(lgaId)).data.items : null, [
    lgaId,
  ]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (pending) return;
    const capN = Number(cap);
    const bad = new Set<string>();
    if (!wardId || !/^\d{4}-\d{2}-\d{2}$/.test(date)) bad.add("ward");
    if (!Number.isInteger(capN) || capN < 1 || capN > 500) bad.add("cap");
    setInvalid(bad);
    if (bad.size) return;

    setPending(true);
    setFailure(null);
    try {
      const res = await api.enrolmentSessions.create({
        wardId,
        electionDate: date,
        cap: capN,
        minutes: Number(minutes),
      });
      onOpened(res.data.id);
    } catch {
      setFailure(g.failed);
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
      <Select value={value} onValueChange={onChange} disabled={off}>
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
        <h2 className="font-serif text-xl font-semibold">{g.newTitle}</h2>
        <p className="max-w-[65ch] text-sm text-pretty text-ink-2">{g.newHelp}</p>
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
            setWardId("");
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
            setWardId("");
          },
          !stateId,
        )}
        {select("ward", t.deploy.ward, wardId, wards.items, setWardId, !lgaId)}
        <Field>
          <FieldLabel htmlFor={`${id}-date`}>{t.deploy.date}</FieldLabel>
          <DatePicker id={`${id}-date`} value={date} min={today} onChange={setDate} />
        </Field>
        {invalid.has("ward") && (
          <FieldError className="sm:col-span-2">{t.deploy.required}</FieldError>
        )}
        <Field data-invalid={invalid.has("cap") ? true : undefined}>
          <FieldLabel htmlFor={`${id}-cap`}>{g.cap}</FieldLabel>
          <Input
            id={`${id}-cap`}
            inputMode="numeric"
            value={cap}
            onChange={(e) => setCap(e.target.value.replace(/\D/g, ""))}
            aria-invalid={invalid.has("cap") ? true : undefined}
          />
          {invalid.has("cap") ? (
            <FieldError>{g.capInvalid}</FieldError>
          ) : (
            <FieldDescription>{g.capHelp}</FieldDescription>
          )}
        </Field>
        <Field>
          <FieldLabel htmlFor={`${id}-minutes`}>{g.duration}</FieldLabel>
          <Select value={minutes} onValueChange={setMinutes}>
            <SelectTrigger id={`${id}-minutes`} className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent position="popper">
              {Object.entries(g.durations).map(([value, label]) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      </FieldGroup>
      <Button type="submit" disabled={pending} size="lg" className="self-start">
        {pending && <Spinner />}
        {pending ? g.opening : g.open}
      </Button>
    </form>
  );
}

const isOpen = (s: EnrolmentSessionSummary) => !s.closedAt && Date.parse(s.closesAt) > Date.now();

function RecentSessions({ onShow }: { onShow: (id: string) => void }) {
  const [items, setItems] = useState<EnrolmentSessionSummary[] | null>(null);
  useEffect(() => {
    let current = true;
    api.enrolmentSessions.list().then(
      (res) => current && setItems(res.data.items),
      () => current && setItems([]),
    );
    return () => {
      current = false;
    };
  }, []);

  return (
    <section
      aria-labelledby="recent-sessions"
      className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-5"
    >
      <h2 id="recent-sessions" className="font-serif text-lg font-semibold">
        {g.recent}
      </h2>
      {items === null ? (
        <Spinner />
      ) : items.length === 0 ? (
        <p className="text-sm text-ink-2">{g.none}</p>
      ) : (
        <ul className="-mx-2 flex flex-col text-sm">
          {items.map((s) => (
            <li key={s.id} className="flex items-center justify-between gap-3 rounded-lg px-2 py-2">
              <span className="flex min-w-0 flex-col">
                <span className="truncate font-medium">{s.wardName}</span>
                <span className="text-ink-2 tabular-nums">
                  {fill(g.rowMeta, {
                    enrolled: s.enrolled,
                    cap: s.cap,
                    state: isOpen(s)
                      ? fill(g.stateOpen, { time: formatTime(s.closesAt) })
                      : g.stateClosed,
                  })}
                </span>
              </span>
              <Button size="sm" variant="outline" onClick={() => onShow(s.id)}>
                {g.resume}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function SessionScreen({ id, onBack }: { id: string; onBack: () => void }) {
  const [session, setSession] = useState<EnrolmentSessionDetail | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [deciding, setDeciding] = useState<string | null>(null);
  const [decideFailed, setDecideFailed] = useState(false);

  const refresh = useCallback(async () => {
    try {
      setSession((await api.enrolmentSessions.get(id)).data);
      setLoadFailed(false);
    } catch {
      setLoadFailed(true);
    }
  }, [id]);

  useEffect(() => {
    const first = setTimeout(() => void refresh(), 0);
    const timer = setInterval(() => void refresh(), POLL_MS);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [refresh]);

  async function decide(request: EnrolmentRequestView, approve: boolean) {
    setDeciding(request.id);
    setDecideFailed(false);
    try {
      await api.enrolmentRequests.decide(request.id, approve);
      await refresh();
    } catch {
      setDecideFailed(true);
    } finally {
      setDeciding(null);
    }
  }

  async function close() {
    try {
      setSession((await api.enrolmentSessions.close(id)).data);
    } catch {
      setLoadFailed(true);
    }
  }

  if (!session) {
    return (
      <div className="flex flex-col gap-4">
        {loadFailed && <Banner tone="error">{g.loadFailed}</Banner>}
        <Spinner />
      </div>
    );
  }

  const pending = session.requests.filter((r) => r.status === "pending");
  const decided = session.requests.filter((r) => r.status !== "pending");
  const open = session.code !== null;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button variant="ghost" onClick={onBack} className="-ml-3">
          <ArrowLeftIcon aria-hidden />
          {g.back}
        </Button>
        {open && (
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button variant="outline">{g.close}</Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>{g.closeTitle}</AlertDialogTitle>
                <AlertDialogDescription>{g.closeBody}</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>{g.keepOpen}</AlertDialogCancel>
                <AlertDialogAction variant="destructive" onClick={() => void close()}>
                  {g.closeConfirm}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        )}
      </div>
      {loadFailed && <Banner tone="error">{g.loadFailed}</Banner>}

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <section
          aria-labelledby="session-screen"
          className="flex flex-col items-center gap-5 rounded-xl border border-line bg-surface p-5 sm:p-8"
          data-testid="session-screen"
        >
          <div className="flex flex-col gap-1 self-stretch">
            <h2 id="session-screen" className="font-serif text-xl font-semibold">
              {open ? g.screenTitle : session.wardName}
            </h2>
            <p className="text-sm text-ink-2">
              {session.wardName},{" "}
              {new Date(`${session.electionDate}T12:00:00`).toLocaleDateString("en-GB", {
                weekday: "long",
                day: "numeric",
                month: "long",
              })}
            </p>
          </div>
          {session.code ? (
            <>
              <QrCode
                value={sessionPayload(session.handle, session.code)}
                label={g.qrLabel}
                size={320}
              />
              <CodeTimer key={session.code} secondsLeft={session.secondsLeft} />
              <div className="flex w-full flex-col gap-1">
                <p className="text-sm text-ink-2">{g.typed}</p>
                <code
                  className="rounded-lg bg-muted px-3 py-2 text-center font-mono text-2xl tracking-wider"
                  data-testid="session-typed"
                >
                  {session.handle} {session.code}
                </code>
              </div>
            </>
          ) : (
            <Banner tone="info">{g.ended}</Banner>
          )}
          <dl className="grid w-full grid-cols-2 gap-4 border-t border-line pt-4 text-sm">
            <div className="flex flex-col gap-0.5">
              <dt className="text-ink-2">{g.placesUsed}</dt>
              <dd className="font-serif text-2xl font-semibold tabular-nums">
                {session.used} / {session.cap}
              </dd>
            </div>
            <div className="flex flex-col gap-0.5">
              <dt className="text-ink-2">{g.enrolled}</dt>
              <dd className="font-serif text-2xl font-semibold tabular-nums">{session.enrolled}</dd>
            </div>
            <p className="col-span-2 text-ink-2">
              {open ? fill(g.closesAt, { time: formatTime(session.closesAt) }) : g.stateClosed}
            </p>
          </dl>
        </section>

        <section aria-labelledby="queue-title" className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <h2
              id="queue-title"
              className="flex items-baseline gap-2 font-serif text-xl font-semibold"
            >
              {g.queueTitle}
              <span className="text-base font-normal text-ink-2 tabular-nums">
                {pending.length}
              </span>
            </h2>
            <p className="text-sm text-pretty text-ink-2">{g.queueHelp}</p>
          </div>
          {decideFailed && <Banner tone="error">{g.decideFailed}</Banner>}
          {pending.length === 0 ? (
            <p className="rounded-xl border border-dashed border-line p-6 text-center text-sm text-ink-2">
              {g.queueEmpty}
            </p>
          ) : (
            <ul className="flex flex-col gap-2" data-testid="queue">
              {pending.map((r) => (
                <li
                  key={r.id}
                  className="flex items-center gap-3 rounded-xl border border-line bg-surface p-3 pl-4"
                >
                  <span
                    className="flex-1 font-mono text-3xl font-semibold tracking-[0.12em] tabular-nums"
                    aria-label={fill(g.number, { code: r.matchCode })}
                  >
                    {r.matchCode}
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={deciding !== null}
                    onClick={() => void decide(r, false)}
                    aria-label={`${g.reject} ${r.matchCode}`}
                  >
                    <XIcon aria-hidden />
                    {g.reject}
                  </Button>
                  <Button
                    size="sm"
                    disabled={deciding !== null}
                    onClick={() => void decide(r, true)}
                    aria-label={`${g.approve} ${r.matchCode}`}
                  >
                    {deciding === r.id ? <Spinner /> : <CheckIcon aria-hidden />}
                    {g.approve}
                  </Button>
                </li>
              ))}
            </ul>
          )}
          {decided.length > 0 && (
            <div className="flex flex-col gap-2">
              <h3 className="text-sm font-semibold">{g.decidedTitle}</h3>
              <ul className="flex flex-col text-sm">
                {decided.map((r) => (
                  <li
                    key={r.id}
                    className="flex items-center justify-between border-b border-line py-2 last:border-0"
                  >
                    <span className="font-mono tabular-nums">{r.matchCode}</span>
                    <span
                      className={cn(
                        r.status === "rejected" ? "text-ink-2" : "font-medium text-primary-700",
                      )}
                    >
                      {r.status === "rejected"
                        ? g.rejected
                        : r.status === "delivered"
                          ? g.enrolled
                          : g.approved}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

/** A thin bar that empties as the code's minute runs out. */
function CodeTimer({ secondsLeft }: { secondsLeft: number }) {
  // Remounted for each new code (keyed by it), so it counts from the server's figure.
  const [deadline] = useState(() => Date.now() + secondsLeft * 1000);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, []);
  const left = Math.max(0, Math.ceil((deadline - now) / 1000));
  return (
    <div className="flex w-full max-w-80 flex-col gap-1.5">
      <div className="h-1 overflow-hidden rounded-full bg-line" aria-hidden>
        <div
          className="h-full bg-primary transition-[width] duration-300 ease-linear"
          style={{ width: `${(left / 60) * 100}%` }}
        />
      </div>
      <p className="text-center text-sm text-ink-2 tabular-nums">
        {fill(g.changesIn, { s: left })}
      </p>
    </div>
  );
}
