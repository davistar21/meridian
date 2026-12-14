"use client";

import {
  b64urlDecode,
  sealIdentity,
  type CustodianKey,
  type PseudonymCredential,
} from "@meridian/core";
import { LockKeyholeIcon } from "lucide-react";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Banner } from "@/components/meridian";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { ApiRequestError } from "@/lib/api/client";
import { api } from "@/lib/api/endpoints";
import { enrolAll, parseScan, type EnrolmentTicket, type Scanned } from "@/lib/observer/enrol";
import { getMessages } from "@/messages";

const t = getMessages().capture.enrol;

// Not in TypeScript's DOM types yet (Chrome on Android has it).
interface BarcodeDetectorLike {
  detect(source: HTMLVideoElement): Promise<{ rawValue: string }[]>;
}
type BarcodeDetectorCtor = new (opts: { formats: string[] }) => BarcodeDetectorLike;
const detectorCtor = () =>
  (globalThis as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector;

function failureMessage(err: unknown) {
  if (!(err instanceof ApiRequestError)) return t.failed;
  if (err.isOffline) return t.offline;
  if (err.info.code === "rate_limited") return t.tooMany;
  if (err.info.code === "conflict") return t.closed;
  return t.failed;
}

type Step =
  | { kind: "start" }
  | {
      kind: "details";
      joinPass: string;
      wardName: string;
      electionDate: string;
      keys: CustodianKey[];
    }
  | { kind: "waiting"; requestId: string; token: string; matchCode: string }
  | { kind: "approved" }
  | { kind: "rejected" };

const POLL_MS = 3000;

export function EnrolScreen({
  onEnrolled,
}: {
  onEnrolled: (credentials: PseudonymCredential[]) => void;
}) {
  const id = useId();
  const [step, setStep] = useState<Step>({ kind: "start" });
  const [typed, setTyped] = useState("");
  const [invalid, setInvalid] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [scanning, setScanning] = useState(false);

  async function redeem(tickets: EnrolmentTicket[]) {
    setPending(true);
    setFailure(null);
    try {
      onEnrolled(await enrolAll(tickets));
    } catch (err) {
      setFailure(failureMessage(err));
      setPending(false);
      setStep({ kind: "start" });
    }
  }

  async function joinSession(handle: string, code: string) {
    setPending(true);
    setFailure(null);
    try {
      const joined = (await api.enrolmentSessions.join({ handle, code })).data;
      setStep({
        kind: "details",
        joinPass: joined.joinPass,
        wardName: joined.wardName,
        electionDate: joined.electionDate,
        keys: joined.custodianKeys,
      });
    } catch (err) {
      setFailure(
        err instanceof ApiRequestError && err.info.code === "bad_request"
          ? t.wrongCode
          : failureMessage(err),
      );
    } finally {
      setPending(false);
    }
  }

  function proceed(scanned: Scanned) {
    if (scanned.kind === "session") void joinSession(scanned.handle, scanned.code);
    else void redeem(scanned.tickets);
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const scanned = parseScan(typed);
    setInvalid(!scanned);
    if (scanned) proceed(scanned);
  }

  if (step.kind === "details") {
    return (
      <DetailsForm
        step={step}
        onSent={(r) => setStep({ kind: "waiting", ...r })}
        onExpired={() => {
          setFailure(t.details.expired);
          setStep({ kind: "start" });
        }}
      />
    );
  }
  if (step.kind === "waiting" || step.kind === "approved" || step.kind === "rejected") {
    return (
      <Waiting
        step={step}
        onTicket={(ticket) => {
          setStep({ kind: "approved" });
          void redeem([ticket]);
        }}
        onRejected={() => setStep({ kind: "rejected" })}
        onRestart={() => setStep({ kind: "start" })}
        failure={failure}
      />
    );
  }

  return (
    <section className="flex flex-1 flex-col gap-5">
      <h1 className="text-2xl font-bold tracking-tight">{t.title}</h1>
      <p className="text-[15px] leading-relaxed">{t.body}</p>
      {failure && <Banner tone="error">{failure}</Banner>}

      {scanning ? (
        <Scanner
          onResult={(text) => {
            const scanned = parseScan(text);
            if (!scanned) return false;
            setScanning(false);
            proceed(scanned);
            return true;
          }}
          onFail={(message) => {
            setScanning(false);
            setFailure(message);
          }}
          onStop={() => setScanning(false)}
        />
      ) : (
        <Button size="lg" className="w-full" disabled={pending} onClick={() => setScanning(true)}>
          {t.scan}
        </Button>
      )}

      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-3">
        <Field data-invalid={invalid ? true : undefined}>
          <FieldLabel htmlFor={`${id}-code`}>{t.typed}</FieldLabel>
          <Input
            id={`${id}-code`}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            aria-invalid={invalid ? true : undefined}
            aria-describedby={`${id}-hint`}
          />
          <FieldDescription id={`${id}-hint`}>{t.typedHint}</FieldDescription>
          {invalid && <FieldError>{t.invalid}</FieldError>}
        </Field>
        <Button type="submit" variant="outline" size="lg" className="w-full" disabled={pending}>
          {pending && <Spinner />}
          {pending ? t.submitting : t.submit}
        </Button>
      </form>
    </section>
  );
}

const dayFormat = new Intl.DateTimeFormat("en-NG", {
  weekday: "long",
  day: "numeric",
  month: "long",
  timeZone: "UTC",
});

/** The observer types their own details; they're sealed here, before they leave the phone. */
function DetailsForm({
  step,
  onSent,
  onExpired,
}: {
  step: Extract<Step, { kind: "details" }>;
  onSent: (r: { requestId: string; token: string; matchCode: string }) => void;
  onExpired: () => void;
}) {
  const id = useId();
  const [fields, setFields] = useState({ fullName: "", phone: "", organisation: "" });
  const [missing, setMissing] = useState<Set<string>>(new Set());
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (pending) return;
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
      const escrow = await sealIdentity(
        {
          fullName: fields.fullName.trim(),
          phone: fields.phone.trim(),
          organisation: fields.organisation.trim(),
        },
        step.keys.map((k) => ({ ...k, publicKeySpki: b64urlDecode(k.publicKeySpki) })),
      );
      const res = (await api.enrolmentRequests.create({ joinPass: step.joinPass, escrow })).data;
      // Sealed and sent: nothing readable stays on screen.
      setFields({ fullName: "", phone: "", organisation: "" });
      onSent(res);
    } catch (err) {
      if (err instanceof ApiRequestError && err.info.code === "bad_request") return onExpired();
      setFailure(failureMessage(err));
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
        value={fields[key]}
        onChange={(e) => setFields((f) => ({ ...f, [key]: e.target.value }))}
        aria-invalid={missing.has(key) ? true : undefined}
      />
      {missing.has(key) && <FieldError>{t.details.required}</FieldError>}
    </Field>
  );

  return (
    <section className="flex flex-1 flex-col gap-5">
      <h1 className="text-2xl font-bold tracking-tight">{t.details.title}</h1>
      <p className="text-[15px] leading-relaxed">
        {t.details.joining
          .replace("{ward}", step.wardName)
          .replace("{date}", dayFormat.format(new Date(`${step.electionDate}T00:00:00Z`)))}
      </p>
      {failure && <Banner tone="error">{failure}</Banner>}
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
        {field("fullName", t.details.fullName)}
        {field("phone", t.details.phone, "tel")}
        {field("organisation", t.details.organisation)}
        <p className="flex gap-2 text-sm text-pretty text-ink-2">
          <LockKeyholeIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          {t.details.sealed}
        </p>
        <Button type="submit" size="lg" className="w-full" disabled={pending}>
          {pending && <Spinner />}
          {pending ? t.details.submitting : t.details.submit}
        </Button>
      </form>
    </section>
  );
}

/** Shows the match number and waits for the officer's decision. */
function Waiting({
  step,
  onTicket,
  onRejected,
  onRestart,
  failure,
}: {
  step: Extract<Step, { kind: "waiting" | "approved" | "rejected" }>;
  onTicket: (ticket: EnrolmentTicket) => void;
  onRejected: () => void;
  onRestart: () => void;
  failure: string | null;
}) {
  const done = useRef({ onTicket, onRejected });
  useEffect(() => {
    done.current = { onTicket, onRejected };
  });

  const requestId = step.kind === "waiting" ? step.requestId : null;
  const token = step.kind === "waiting" ? step.token : null;
  useEffect(() => {
    if (!requestId || !token) return;
    let stopped = false;
    const poll = async () => {
      try {
        const res = (await api.enrolmentRequests.status(requestId, token)).data;
        if (stopped) return;
        if (res.status === "rejected") return done.current.onRejected();
        if (res.ticket) return done.current.onTicket(res.ticket);
      } catch {
        // No signal for a moment: keep waiting.
      }
      if (!stopped) timer = setTimeout(() => void poll(), POLL_MS);
    };
    let timer = setTimeout(() => void poll(), POLL_MS);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [requestId, token]);

  const [matchCode] = useState(step.kind === "waiting" ? step.matchCode : "");

  return (
    <section className="flex flex-1 flex-col gap-5">
      {step.kind === "rejected" ? (
        <>
          <Banner tone="error">{t.waiting.rejected}</Banner>
          <Button size="lg" className="w-full" onClick={onRestart}>
            {t.waiting.startAgain}
          </Button>
        </>
      ) : (
        <>
          <h1 className="text-2xl font-bold tracking-tight">{t.waiting.title}</h1>
          <p className="text-[15px] leading-relaxed">{t.waiting.body}</p>
          <div className="flex flex-col items-center gap-1 rounded-xl border border-line py-8">
            <span className="text-sm text-ink-2">{t.waiting.numberLabel}</span>
            <span
              className="font-mono text-6xl font-semibold tracking-[0.15em] tabular-nums"
              data-testid="match-code"
            >
              {matchCode}
            </span>
          </div>
          {failure && <Banner tone="error">{failure}</Banner>}
          <p role="status" className="flex items-center gap-2 text-sm text-ink-2">
            <Spinner />
            {step.kind === "approved" ? t.waiting.approved : t.waiting.pending}
          </p>
        </>
      )}
    </section>
  );
}

function Scanner({
  onResult,
  onFail,
  onStop,
}: {
  onResult: (text: string) => boolean;
  onFail: (message: string) => void;
  onStop: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const done = useRef({ onResult, onFail });

  useEffect(() => {
    done.current = { onResult, onFail };
  });

  useEffect(() => {
    const Ctor = detectorCtor();
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setInterval> | undefined;
    let stopped = false;

    void (async () => {
      if (!Ctor) return done.current.onFail(t.noScanner);
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "environment" },
          audio: false,
        });
      } catch {
        return done.current.onFail(t.cameraDenied);
      }
      if (stopped || !videoRef.current) return;
      videoRef.current.srcObject = stream;
      await videoRef.current.play().catch(() => undefined);
      const detector = new Ctor({ formats: ["qr_code"] });
      timer = setInterval(() => {
        const video = videoRef.current;
        if (!video || video.readyState < 2) return;
        void detector.detect(video).then((codes) => {
          for (const c of codes) if (done.current.onResult(c.rawValue)) return;
        });
      }, 300);
    })();

    return () => {
      stopped = true;
      clearInterval(timer);
      stream?.getTracks().forEach((tr) => tr.stop());
    };
  }, []);

  return (
    <div className="flex flex-col gap-3">
      <video
        ref={videoRef}
        muted
        playsInline
        className="aspect-square w-full rounded-xl bg-black object-cover"
        aria-label={t.scan}
      />
      <Button variant="outline" onClick={onStop}>
        {t.stopScan}
      </Button>
    </div>
  );
}
