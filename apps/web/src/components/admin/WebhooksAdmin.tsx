"use client";

import {
  CreateWebhookRequest,
  WebhookEvent,
  type Webhook,
  type WebhookDelivery,
} from "@meridian/core";
import { useEffect, useId, useState, type FormEvent } from "react";
import { Banner, DetailsDialog, RowButton, rowClickable, StatusBadge } from "@/components/meridian";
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
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ApiRequestError } from "@/lib/api/client";
import { api } from "@/lib/api/endpoints";
import { fill, formatDateTime } from "@/lib/incidents/format";
import { getMessages } from "@/messages";

const t = getMessages().integrations.webhooks;

type Created = { name: string; secret: string };

/** Admin: add, turn on and off, test and delete outbound webhooks. */
export function WebhooksAdmin() {
  const [hooks, setHooks] = useState<Webhook[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<Created | null>(null);
  const [tick, setTick] = useState(0);
  const reload = () => setTick((n) => n + 1);

  useEffect(() => {
    let current = true;
    api.webhooks.list().then(
      (res) => current && setHooks(res.data.items),
      () => current && setError(t.loadFailed),
    );
    return () => {
      current = false;
    };
  }, [tick]);

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
      <section className="flex min-w-0 flex-col gap-3">
        {error && <Banner tone="error">{error}</Banner>}
        {created && <SecretCard created={created} onDone={() => setCreated(null)} />}
        <div className="overflow-x-auto rounded-xl border border-line bg-surface">
          <Table aria-label={t.title}>
            <TableHeader>
              <TableRow>
                <TableHead>{t.name}</TableHead>
                <TableHead>{t.status}</TableHead>
                <TableHead>{t.lastDelivery}</TableHead>
                <TableHead>
                  <span className="sr-only">{t.actions}</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {hooks === null ? (
                [0, 1].map((i) => (
                  <TableRow key={i}>
                    <TableCell colSpan={4}>
                      <Skeleton className="h-6 w-full" />
                    </TableCell>
                  </TableRow>
                ))
              ) : hooks.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={4} className="py-8 text-center text-ink-2">
                    {t.empty}
                  </TableCell>
                </TableRow>
              ) : (
                hooks.map((h) => (
                  <HookRow key={h.id} hook={h} onChanged={reload} onError={setError} />
                ))
              )}
            </TableBody>
          </Table>
        </div>
      </section>
      <CreateForm
        onCreated={(c) => {
          setCreated(c);
          reload();
        }}
      />
    </div>
  );
}

function deliveryBadge(status: WebhookDelivery["status"]) {
  const kind = status === "delivered" ? "pass" : status === "failed" ? "flag" : "inconclusive";
  return <StatusBadge kind={kind}>{t.delivery[status]}</StatusBadge>;
}

function HookRow({
  hook: h,
  onChanged,
  onError,
}: {
  hook: Webhook;
  onChanged: () => void;
  onError: (message: string | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const [deliveries, setDeliveries] = useState<WebhookDelivery[] | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function loadDeliveries() {
    try {
      setDeliveries((await api.webhooks.deliveries(h.id)).data.items);
    } catch {
      setDeliveries([]);
    }
  }

  function openDialog(next: boolean) {
    setOpen(next);
    setNote(null);
    if (next) void loadDeliveries();
  }

  async function act(run: () => Promise<unknown>, done?: string) {
    setBusy(true);
    onError(null);
    try {
      await run();
      if (done) setNote(done);
      onChanged();
      await loadDeliveries();
    } catch (err) {
      setNote(
        err instanceof ApiRequestError && err.info.status === 409 ? t.testOff : t.actionFailed,
      );
    } finally {
      setBusy(false);
    }
  }

  const status = (
    <StatusBadge kind={h.active ? "pass" : "inconclusive"}>{h.active ? t.on : t.off}</StatusBadge>
  );

  return (
    <TableRow className={rowClickable}>
      <TableCell className="max-w-80">
        <RowButton label={fill(t.open, { name: h.name })} onClick={() => openDialog(true)}>
          <span className="block truncate font-medium">{h.name}</span>
          <span className="block truncate font-mono text-[13px] text-ink-2">{h.url}</span>
        </RowButton>
      </TableCell>
      <TableCell>{status}</TableCell>
      <TableCell className="text-sm whitespace-nowrap text-ink-2">
        {h.lastDelivery ? (
          <span className="flex items-center gap-2">
            {deliveryBadge(h.lastDelivery.status)}
            <span className="tabular-nums">{formatDateTime(h.lastDelivery.at)}</span>
          </span>
        ) : (
          t.never
        )}
      </TableCell>
      <TableCell>
        <DetailsDialog
          open={open}
          onOpenChange={openDialog}
          title={h.name}
          rows={[
            { label: t.url, value: <span className="font-mono text-sm break-all">{h.url}</span> },
            { label: t.events, value: h.events.map((e) => t.event[e]).join(", ") },
            {
              label: t.status,
              value: (
                <label className="flex items-center gap-3">
                  <Switch
                    checked={h.active}
                    disabled={busy}
                    onCheckedChange={(active) =>
                      void act(() => api.webhooks.update(h.id, { active }))
                    }
                  />
                  {h.active ? t.on : t.off}
                </label>
              ),
            },
            { label: t.created, value: formatDateTime(h.createdAt) },
          ]}
        >
          <div className="flex w-full flex-col gap-3">
            {note && <Banner tone="info">{note}</Banner>}
            <h3 className="text-sm font-semibold">{t.recent}</h3>
            <DeliveryList items={deliveries} />
            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                disabled={busy || !h.active}
                onClick={() => void act(() => api.webhooks.test(h.id), t.testQueued)}
              >
                {busy && <Spinner />}
                {t.test}
              </Button>
              <Button variant="ghost" disabled={busy} onClick={() => void loadDeliveries()}>
                {t.refresh}
              </Button>
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button variant="destructive" className="ml-auto" disabled={busy}>
                    {t.remove}
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>{fill(t.confirmRemove, { name: h.name })}</AlertDialogTitle>
                    <AlertDialogDescription>{t.confirmRemoveBody}</AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>{t.cancel}</AlertDialogCancel>
                    <AlertDialogAction
                      variant="destructive"
                      onClick={() =>
                        void api.webhooks.remove(h.id).then(
                          () => {
                            setOpen(false);
                            onChanged();
                          },
                          () => onError(t.actionFailed),
                        )
                      }
                    >
                      {t.remove}
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </div>
          </div>
        </DetailsDialog>
      </TableCell>
    </TableRow>
  );
}

function DeliveryList({ items }: { items: WebhookDelivery[] | null }) {
  if (items === null) return <Skeleton className="h-16 w-full" />;
  if (items.length === 0) return <p className="text-sm text-ink-2">{t.noDeliveries}</p>;
  return (
    <ul className="flex flex-col divide-y divide-line rounded-lg border border-line text-sm">
      {items.map((d) => (
        <li key={d.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2">
          {deliveryBadge(d.status)}
          <span>{t.event[d.event]}</span>
          <span className="text-ink-2 tabular-nums">{formatDateTime(d.createdAt)}</span>
          <span className="ml-auto text-ink-2">
            {d.lastError ??
              (d.responseStatus ? fill(t.answered, { code: String(d.responseStatus) }) : "")}
            {d.attempts > 1 && ` (${fill(t.attempts, { n: String(d.attempts) })})`}
          </span>
        </li>
      ))}
    </ul>
  );
}

type Errors = Partial<Record<"name" | "url" | "events", string>>;

function CreateForm({ onCreated }: { onCreated: (c: Created) => void }) {
  const id = useId();
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [events, setEvents] = useState<WebhookEvent[]>(["incident.reviewed"]);
  const [errors, setErrors] = useState<Errors>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    setFailure(null);
    const parsed = CreateWebhookRequest.safeParse({ name, url, events });
    const next: Errors = {};
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const f = issue.path[0];
        if (f === "name") next.name = t.missing.name;
        if (f === "url") next.url = t.missing.url;
        if (f === "events") next.events = t.missing.events;
      }
    }
    setErrors(next);
    if (!parsed.success) return;
    setPending(true);
    try {
      const res = await api.webhooks.create(parsed.data);
      onCreated({ name: res.data.webhook.name, secret: res.data.secret });
      setName("");
      setUrl("");
    } catch (err) {
      setFailure(
        err instanceof ApiRequestError && err.info.status === 400 ? t.badUrl : t.createFailed,
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <form
      onSubmit={onSubmit}
      noValidate
      aria-busy={pending}
      className="h-fit rounded-xl border border-line bg-surface p-4"
    >
      <FieldGroup className="gap-4">
        <h2 className="font-serif text-xl font-semibold">{t.add}</h2>
        {failure && <Banner tone="error">{failure}</Banner>}
        <Field data-invalid={errors.name ? true : undefined}>
          <FieldLabel htmlFor={`${id}-name`}>{t.name}</FieldLabel>
          <Input
            id={`${id}-name`}
            value={name}
            maxLength={80}
            placeholder={t.namePlaceholder}
            onChange={(e) => setName(e.target.value)}
            aria-invalid={errors.name ? true : undefined}
          />
          {errors.name && <FieldError>{errors.name}</FieldError>}
        </Field>
        <Field data-invalid={errors.url ? true : undefined}>
          <FieldLabel htmlFor={`${id}-url`}>{t.url}</FieldLabel>
          <Input
            id={`${id}-url`}
            type="url"
            inputMode="url"
            value={url}
            placeholder="https://"
            autoComplete="off"
            onChange={(e) => setUrl(e.target.value)}
            aria-invalid={errors.url ? true : undefined}
          />
          {errors.url && <FieldError>{errors.url}</FieldError>}
        </Field>
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-medium">{t.events}</legend>
          {WebhookEvent.options.map((e) => (
            <div key={e} className="flex items-start gap-3 text-sm">
              <Checkbox
                id={`${id}-${e}`}
                className="mt-0.5"
                checked={events.includes(e)}
                onCheckedChange={(on) =>
                  setEvents((prev) => (on ? [...prev, e] : prev.filter((x) => x !== e)))
                }
              />
              <label htmlFor={`${id}-${e}`}>
                <span className="block font-medium">{t.event[e]}</span>
                <span className="block text-ink-2">{t.eventHint[e]}</span>
              </label>
            </div>
          ))}
          {errors.events && <FieldError>{errors.events}</FieldError>}
        </fieldset>
        <Button type="submit" disabled={pending}>
          {pending && <Spinner />}
          {pending ? t.creating : t.create}
        </Button>
      </FieldGroup>
    </form>
  );
}

/** The signing secret, held only in component state until "Done". */
function SecretCard({ created, onDone }: { created: Created; onDone: () => void }) {
  return (
    <section
      className="flex flex-col gap-3 rounded-xl border-2 border-saffron bg-surface p-4"
      aria-labelledby="webhook-secret-title"
    >
      <h2 id="webhook-secret-title" className="font-serif text-xl font-semibold">
        {fill(t.secretTitle, { name: created.name })}
      </h2>
      <Banner tone="info">{t.secretWarn}</Banner>
      <div className="rounded-lg bg-muted px-3 py-2">
        <div className="text-sm font-semibold text-ink">{t.secret}</div>
        <code className="block font-mono text-sm break-all select-all">{created.secret}</code>
      </div>
      <Button variant="outline" className="self-start" onClick={onDone}>
        {t.done}
      </Button>
    </section>
  );
}
