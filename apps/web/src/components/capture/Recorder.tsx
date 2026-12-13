"use client";

import { useEffect, useRef, useState } from "react";
import { Banner, ConfirmDialog } from "@/components/meridian";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { EvidenceBuilder, type LocationFix } from "@/lib/observer/evidence";
import { fill } from "@/lib/incidents/format";
import { getMessages } from "@/messages";
import { getLocation, startMotion } from "./sensors";

const t = getMessages().capture.recorder;
const CHUNK_MS = 2_000;
const VIDEO_TYPES = ["video/webm;codecs=vp8,opus", "video/webm", "video/mp4"];

interface Session {
  stream: MediaStream;
  origin: number;
  startedAt: string;
  motion: ReturnType<typeof startMotion>;
  location: Promise<LocationFix | null>;
  builder: EvidenceBuilder;
  recorder?: MediaRecorder;
  queue: Promise<void>;
}

export interface Capture {
  captureType: "video" | "photo";
  mimeType: string;
  startedAt: string;
  endedAt: string;
  monotonicDurationMs: number;
  location: LocationFix | null;
  evidence: Awaited<ReturnType<EvidenceBuilder["finish"]>>;
}

async function openCamera(withAudio: boolean): Promise<MediaStream> {
  const video = { facingMode: "environment", height: { ideal: 480 } };
  try {
    return await navigator.mediaDevices.getUserMedia({ video, audio: withAudio });
  } catch (err) {
    // Some phones refuse the microphone but allow the camera.
    if (withAudio) return navigator.mediaDevices.getUserMedia({ video, audio: false });
    throw err;
  }
}

/**
 * Live capture only: there is no file picker anywhere in this app. Video is
 * cut into 2-second chunks, and each chunk is hashed into the chain the
 * moment it arrives, with the motion recorded during it.
 */
export function Recorder({
  mode,
  onDone,
  onCancel,
}: {
  mode: "video" | "photo";
  onDone: (c: Capture) => void;
  onCancel: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const session = useRef<Session | null>(null);
  const [phase, setPhase] = useState<"starting" | "live" | "finishing" | "error">("starting");
  const [error, setError] = useState<string | null>(null);
  const [sealed, setSealed] = useState(0);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      let stream: MediaStream;
      try {
        stream = await openCamera(mode === "video");
      } catch (err) {
        if (cancelled) return;
        setPhase("error");
        setError(
          err instanceof DOMException && err.name === "NotAllowedError"
            ? t.cameraDenied
            : t.cameraFailed,
        );
        return;
      }
      if (cancelled) return stream.getTracks().forEach((tr) => tr.stop());

      const origin = performance.now();
      const s: Session = {
        stream,
        origin,
        startedAt: new Date().toISOString(),
        motion: startMotion(origin),
        location: getLocation(),
        builder: new EvidenceBuilder(),
        queue: Promise.resolve(),
      };
      session.current = s;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => undefined);
      }

      if (mode === "video") {
        const mimeType = VIDEO_TYPES.find((m) => MediaRecorder.isTypeSupported(m)) ?? "";
        const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
        recorder.ondataavailable = (e) => {
          if (e.data.size === 0) return;
          const motion = s.motion.take(); // the samples recorded during this chunk
          s.queue = s.queue.then(async () => {
            await s.builder.addChunk(new Uint8Array(await e.data.arrayBuffer()), motion);
            setSealed(s.builder.sealedCount);
          });
        };
        recorder.start(CHUNK_MS);
        s.recorder = recorder;
      }
      setPhase("live");
    })();

    return () => {
      cancelled = true;
      const s = session.current;
      s?.motion.stop();
      if (s?.recorder?.state === "recording") s.recorder.stop();
      s?.stream.getTracks().forEach((tr) => tr.stop());
    };
  }, [mode]);

  async function finish(captureType: "video" | "photo", mimeType: string) {
    const s = session.current;
    if (!s) return;
    const endedAt = new Date().toISOString();
    const duration = performance.now() - s.origin;
    s.motion.stop();
    s.stream.getTracks().forEach((tr) => tr.stop());
    let evidence: Capture["evidence"];
    try {
      await s.queue;
      evidence = await s.builder.finish(await s.location);
    } catch {
      setPhase("error");
      setError(t.cameraFailed);
      return;
    }
    onDone({
      captureType,
      mimeType,
      startedAt: s.startedAt,
      endedAt,
      monotonicDurationMs: duration,
      location: await s.location,
      evidence,
    });
  }

  function stopVideo() {
    const s = session.current;
    const recorder = s?.recorder;
    if (!s || !recorder) return;
    setPhase("finishing");
    recorder.addEventListener(
      "stop",
      () => void finish("video", recorder.mimeType || "video/webm"),
      { once: true },
    );
    recorder.stop();
  }

  async function takePhoto() {
    const s = session.current;
    const video = videoRef.current;
    if (!s || !video) return;
    setPhase("finishing");
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext("2d")?.drawImage(video, 0, 0);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.9));
    if (!blob) {
      setPhase("error");
      setError(t.cameraFailed);
      return;
    }
    // One chunk, with the second of motion before the shutter.
    await s.builder.addChunk(new Uint8Array(await blob.arrayBuffer()), s.motion.recent(1_000));
    await finish("photo", "image/jpeg");
  }

  return (
    <section className="flex flex-1 flex-col gap-3">
      <div className="relative overflow-hidden rounded-xl bg-black">
        <video ref={videoRef} muted playsInline className="aspect-[3/4] w-full object-cover" />
        {phase === "live" && mode === "video" && (
          <p
            className="absolute top-3 right-3 flex items-center gap-2 rounded-full bg-black/70 px-3 py-1.5 text-sm font-semibold text-white"
            aria-live="polite"
            data-testid="sealed-count"
          >
            <span aria-hidden="true" className="size-2.5 animate-pulse rounded-full bg-record" />
            {t.recording} · {fill(t.sealed, { n: sealed })}
          </p>
        )}
      </div>
      {error && <Banner tone="error">{error}</Banner>}
      {phase === "live" && mode === "video" && <p className="text-sm text-ink-2">{t.motionHint}</p>}
      {/* Camera-style controls: one big shutter in the middle, cancel off to the side. */}
      <div className="mt-auto grid grid-cols-[1fr_auto_1fr] items-center pt-2">
        {mode === "video" && phase === "live" ? (
          // Mid-recording, Cancel throws away footage: ask first.
          <ConfirmDialog
            title={t.cancelTitle}
            body={t.cancelBody}
            confirm={t.cancelConfirm}
            cancel={t.keepRecording}
            onConfirm={onCancel}
          >
            <Button variant="ghost" size="lg" className="justify-self-start">
              {t.cancel}
            </Button>
          </ConfirmDialog>
        ) : (
          <Button variant="ghost" size="lg" className="justify-self-start" onClick={onCancel}>
            {t.cancel}
          </Button>
        )}
        <button
          type="button"
          aria-label={phase === "starting" ? t.starting : mode === "video" ? t.stop : t.capture}
          disabled={phase !== "live"}
          onClick={mode === "video" ? stopVideo : () => void takePhoto()}
          className="flex size-20 items-center justify-center rounded-full border-4 border-ink bg-surface shadow-md transition-transform active:scale-95 disabled:opacity-50"
        >
          {phase !== "live" ? (
            <Spinner className="size-7" />
          ) : mode === "video" ? (
            <span aria-hidden="true" className="size-8 rounded-md bg-record" />
          ) : (
            <span aria-hidden="true" className="size-14 rounded-full bg-ink" />
          )}
        </button>
        <span />
      </div>
    </section>
  );
}
