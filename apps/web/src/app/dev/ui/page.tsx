import { notFound } from "next/navigation";
import {
  Banner,
  Button,
  Card,
  EmptyState,
  HashText,
  MockOutline,
  SelectField,
  Skeleton,
  StatusBadge,
  TextareaField,
  TextField,
} from "@/components/ui";
import { playfair } from "../../fonts";

export const metadata = { title: "UI preview" };

const SAMPLE_HASH = "9f3c51e20b7a" + "4d2e".repeat(10) + "44d1a71e2b3c";

/** Every core component in one place, for review and for axe checks. Dev only. */
export default function UiPreview() {
  if (process.env.NODE_ENV === "production") notFound();

  return (
    <main className={`${playfair.variable} mx-auto flex max-w-5xl flex-col gap-8 px-6 py-10`}>
      <header className="flex flex-col gap-2">
        <p className="text-xs font-semibold tracking-[0.12em] text-ink-3 uppercase">
          Meridian · UI preview
        </p>
        <h1 className="font-serif text-4xl font-semibold">Core components</h1>
      </header>

      <Card className="flex flex-col gap-4">
        <h2 className="text-lg font-semibold">Buttons</h2>
        <div className="flex flex-wrap items-center gap-3">
          <Button size="lg">Send report</Button>
          <Button size="lg" variant="secondary">
            Save for later
          </Button>
          <Button variant="ink">Confirm type</Button>
          <Button variant="quiet">Dismiss</Button>
          <Button variant="danger">Escalate</Button>
          <Button loading>Sending</Button>
          <Button disabled>Disabled</Button>
        </div>
      </Card>

      <Card className="grid gap-5 md:grid-cols-2">
        <h2 className="text-lg font-semibold md:col-span-2">Fields</h2>
        <TextField label="Enrolment code" defaultValue="K7Q-4MXD-29" mono />
        <TextField
          label="Enrolment code"
          defaultValue="K7Q-0000-00"
          mono
          hint="Shown on your officer's screen"
          error="That code has expired. Ask your officer for a new one."
        />
        <SelectField label="Ward" defaultValue="w3">
          <option value="w3">Demo Ward 3</option>
          <option value="w4">Demo Ward 4</option>
        </SelectField>
        <TextareaField label="Anything to add? (optional)" rows={2} />
      </Card>

      <Card className="flex flex-col gap-4">
        <h2 className="text-lg font-semibold">Status and evidence data</h2>
        <div className="flex flex-wrap gap-2">
          <StatusBadge kind="pass">Signature valid</StatusBadge>
          <StatusBadge kind="flag">Possible screen replay</StatusBadge>
          <StatusBadge kind="inconclusive" />
          <StatusBadge kind="multiWitness">3 witnesses</StatusBadge>
          <StatusBadge kind="duress" />
          <StatusBadge kind="mock" />
        </div>
        <HashText label="Chain head · SHA-256" value={SAMPLE_HASH} />
      </Card>

      <div className="flex flex-col gap-3">
        <Banner tone="info">The observer app is built in stage 3.</Banner>
        <Banner tone="offline" title="No signal.">
          2 reports are safe on this phone and will send by themselves.
        </Banner>
        <Banner tone="error">Upload failed. It will retry when you’re back online.</Banner>
        <Banner tone="duress" title="Duress alert.">
          An observer in Demo Ward 1 may be at risk.
        </Banner>
        <Banner tone="mock">Served by mock endpoints (x-meridian-mock).</Banner>
      </div>

      <MockOutline mocked>
        <Card>
          <EmptyState title="No incidents yet">
            New reports appear here as observers send them.
          </EmptyState>
        </Card>
      </MockOutline>

      <Card className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">Loading</h2>
        <Skeleton className="h-5 w-2/3" />
        <Skeleton className="h-5 w-1/2" />
      </Card>

      <section className="flex flex-col gap-4 rounded-card bg-night p-6 text-night-text">
        <h2 className="text-lg font-semibold">Night (camera screens)</h2>
        <div className="flex gap-1">
          {Array.from({ length: 24 }, (_, i) => (
            <div
              key={i}
              className={`h-1.5 flex-1 rounded-sm ${i < 21 ? "bg-secondary" : "bg-night-line"}`}
            />
          ))}
        </div>
        <p className="font-mono text-xs text-night-muted">
          each bar = 2 s, hashed and chained as it records
        </p>
      </section>
    </main>
  );
}
