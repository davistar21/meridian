import { Banner } from "@/components/meridian";

/** Placeholder until stage 3 builds the observer flow (welcome, enrol, home). */
export default function CaptureHome() {
  return (
    <main className="flex flex-1 flex-col gap-4">
      <h1 className="text-2xl font-bold tracking-tight">Notes</h1>
      <Banner tone="info">The observer app is built in stage 3 (4–5 Dec).</Banner>
    </main>
  );
}
