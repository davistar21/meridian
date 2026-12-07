"use client";

import type { PseudonymCredential } from "@meridian/core";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Banner } from "@/components/meridian";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { ApiRequestError } from "@/lib/api/client";
import { enrol, parseEnrolment, type EnrolmentTicket } from "@/lib/observer/enrol";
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
  return err instanceof ApiRequestError && err.isOffline ? t.offline : t.failed;
}

export function EnrolScreen({ onEnrolled }: { onEnrolled: (c: PseudonymCredential) => void }) {
  const id = useId();
  const [typed, setTyped] = useState("");
  const [invalid, setInvalid] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [scanning, setScanning] = useState(false);

  async function join(ticket: EnrolmentTicket) {
    setPending(true);
    setFailure(null);
    try {
      onEnrolled(await enrol(ticket));
    } catch (err) {
      setFailure(failureMessage(err));
      setPending(false);
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const ticket = parseEnrolment(typed);
    setInvalid(!ticket);
    if (ticket) void join(ticket);
  }

  return (
    <section className="flex flex-1 flex-col gap-5">
      <h1 className="text-2xl font-bold tracking-tight">{t.title}</h1>
      <p className="text-[15px] leading-relaxed">{t.body}</p>
      {failure && <Banner tone="error">{failure}</Banner>}

      {scanning ? (
        <Scanner
          onResult={(text) => {
            const ticket = parseEnrolment(text);
            if (!ticket) return false;
            setScanning(false);
            void join(ticket);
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
