import { notFound } from "next/navigation";
import { Banner, HashText, MockOutline, StatusBadge } from "@/components/meridian";
import { PreviewInteractive } from "./PreviewInteractive";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { playfair } from "../../fonts";

export const metadata = { title: "UI preview" };

const SAMPLE_HASH = "9f3c51e20b7a" + "4d2e".repeat(10) + "44d1a71e2b3c";

const rows = [
  { type: "Result sheet filled early", ward: "Demo Ward 3", status: "multiWitness" as const },
  { type: "Collation disrupted", ward: "Demo Ward 5", status: "flag" as const },
  { type: "BVAS not working", ward: "Demo Ward 4", status: "inconclusive" as const },
];

/**
 * Every component we use, in Meridian's theme, for review and for the axe and
 * CSP end-to-end checks. Hidden in production unless ENABLE_UI_PREVIEW=true.
 */
export default function UiPreview() {
  if (process.env.NODE_ENV === "production" && process.env.ENABLE_UI_PREVIEW !== "true") {
    notFound();
  }

  return (
    <main className={`${playfair.variable} mx-auto flex max-w-5xl flex-col gap-8 px-6 py-10`}>
      <header className="flex flex-col gap-2">
        <p className="text-xs font-semibold tracking-[0.12em] text-muted-foreground uppercase">
          Meridian · UI preview
        </p>
        <h1 className="font-serif text-4xl font-semibold">Components</h1>
        <p className="text-sm text-muted-foreground">
          shadcn/ui (Radix) themed with Meridian tokens, plus Meridian&rsquo;s own status pieces.
        </p>
      </header>

      <Card>
        <CardHeader>
          <CardTitle>Buttons</CardTitle>
          <CardDescription>Use the touch size for primary actions on phones.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-3">
          <Button size="touch">Send report</Button>
          <Button size="touch" variant="outline">
            Save for later
          </Button>
          <Button>Confirm type</Button>
          <Button variant="secondary">Dismiss</Button>
          <Button variant="destructive">Escalate</Button>
          <Button variant="ghost">Cancel</Button>
          <Button variant="link">View access log</Button>
          <Button disabled>
            <Spinner />
            Sending
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Fields</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-5 md:grid-cols-2">
          <Field>
            <FieldLabel htmlFor="code">Enrolment code</FieldLabel>
            <Input id="code" defaultValue="K7Q-4MXD-29" className="font-mono" />
            <FieldDescription>Shown on your officer&rsquo;s screen</FieldDescription>
          </Field>
          <Field data-invalid>
            <FieldLabel htmlFor="code-bad">Enrolment code</FieldLabel>
            <Input
              id="code-bad"
              defaultValue="K7Q-0000-00"
              aria-invalid
              aria-describedby="code-bad-error"
              className="font-mono"
            />
            <FieldError id="code-bad-error">
              That code has expired. Ask your officer for a new one.
            </FieldError>
          </Field>
          <Field className="md:col-span-2">
            <FieldLabel htmlFor="note">Anything to add? (optional)</FieldLabel>
            <Textarea id="note" rows={2} />
          </Field>
        </CardContent>
      </Card>

      <PreviewInteractive />

      <Card>
        <CardHeader>
          <CardTitle>Status and evidence data</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="flex flex-wrap gap-2">
            <StatusBadge kind="pass">Signature valid</StatusBadge>
            <StatusBadge kind="flag">Possible screen replay</StatusBadge>
            <StatusBadge kind="inconclusive" />
            <StatusBadge kind="multiWitness">3 witnesses</StatusBadge>
            <StatusBadge kind="duress" />
            <StatusBadge kind="mock" />
            <Badge variant="outline">AI suggestion · decision support</Badge>
          </div>
          <HashText label="Chain head · SHA-256" value={SAMPLE_HASH} />
        </CardContent>
      </Card>

      <MockOutline mocked>
        <Card>
          <CardHeader>
            <CardTitle>Incidents (table)</CardTitle>
          </CardHeader>
          <CardContent>
            <Table aria-label="Incidents">
              <TableHeader>
                <TableRow>
                  <TableHead>Incident</TableHead>
                  <TableHead>Ward</TableHead>
                  <TableHead>Checks</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r) => (
                  <TableRow key={r.type}>
                    <TableCell className="font-medium">{r.type}</TableCell>
                    <TableCell>{r.ward}</TableCell>
                    <TableCell>
                      <StatusBadge kind={r.status} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </MockOutline>

      <div className="flex flex-col gap-3">
        <Alert>
          <AlertTitle>Session expires soon</AlertTitle>
          <AlertDescription>
            You&rsquo;ll be signed out after 1 hour without activity.
          </AlertDescription>
        </Alert>
        <Banner tone="offline" title="No signal.">
          2 reports are safe on this phone and will send by themselves.
        </Banner>
        <Banner tone="error">Upload failed. It will retry when you&rsquo;re back online.</Banner>
        <Banner tone="duress" title="Duress alert.">
          An observer in Demo Ward 1 may be at risk.
        </Banner>
        <Banner tone="mock">Served by mock endpoints (x-meridian-mock).</Banner>
      </div>

      <Card>
        <CardContent className="flex flex-col gap-4">
          <Empty>
            <EmptyHeader>
              <EmptyTitle>No incidents yet</EmptyTitle>
              <EmptyDescription>New reports appear here as observers send them.</EmptyDescription>
            </EmptyHeader>
          </Empty>
          <Skeleton className="h-5 w-2/3" />
          <Skeleton className="h-5 w-1/2" />
        </CardContent>
      </Card>

      <section className="flex flex-col gap-4 rounded-2xl bg-night p-6 text-night-text">
        <h2 className="text-lg font-semibold">Night (camera screens)</h2>
        <div className="flex gap-1">
          {Array.from({ length: 24 }, (_, i) => (
            <div
              key={i}
              className={`h-1.5 flex-1 rounded-sm ${i < 21 ? "bg-saffron" : "bg-night-line"}`}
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
