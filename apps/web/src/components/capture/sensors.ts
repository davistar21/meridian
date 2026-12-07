import type { LocationFix, MotionSample } from "@/lib/observer/evidence";

type MotionPermission = { requestPermission?: () => Promise<"granted" | "denied"> };

/** iOS asks for motion access; it must be called from a tap. Elsewhere it's a no-op. */
export async function requestMotionPermission(): Promise<void> {
  const ctor = (globalThis as { DeviceMotionEvent?: MotionPermission }).DeviceMotionEvent;
  if (ctor?.requestPermission) await ctor.requestPermission().catch(() => "denied");
}

/** Samples devicemotion at up to 10 Hz, timestamped from `origin` (performance.now()). */
export function startMotion(origin: number) {
  const samples: MotionSample[] = [];
  let last = -Infinity;
  const onMotion = (e: DeviceMotionEvent) => {
    const now = performance.now();
    if (now - last < 100) return;
    last = now;
    const a = e.accelerationIncludingGravity;
    const r = e.rotationRate;
    samples.push({
      t: Math.round(now - origin),
      a: a && a.x !== null ? [a.x ?? 0, a.y ?? 0, a.z ?? 0] : null,
      r: r && r.alpha !== null ? [r.alpha ?? 0, r.beta ?? 0, r.gamma ?? 0] : null,
    });
  };
  window.addEventListener("devicemotion", onMotion);
  let taken = 0;
  return {
    /** Samples since the previous call: one chunk's worth. */
    take(): MotionSample[] {
      const out = samples.slice(taken);
      taken = samples.length;
      return out;
    },
    /** The last `ms` milliseconds of samples (a photo's motion burst). */
    recent(ms: number): MotionSample[] {
      const from = performance.now() - origin - ms;
      return samples.filter((s) => s.t >= from);
    },
    stop: () => window.removeEventListener("devicemotion", onMotion),
  };
}

/** One GPS fix, or null if refused or too slow. Never stored outside the sealed report. */
export function getLocation(timeoutMs = 15_000): Promise<LocationFix | null> {
  return new Promise((resolve) => {
    if (!("geolocation" in navigator)) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      (p) =>
        resolve({
          lat: p.coords.latitude,
          lng: p.coords.longitude,
          accuracyM: Math.round(p.coords.accuracy),
          capturedAt: new Date(p.timestamp).toISOString(),
        }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 30_000 },
    );
  });
}
