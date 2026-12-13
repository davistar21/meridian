"use client";

import { CustodyAction, type AccessLogEntry, type ListAccessLogResponse } from "@meridian/core";
import { useEffect, useId, useState } from "react";
import Link from "next/link";
import { Banner, DetailsDialog, RowButton, rowClickable } from "@/components/meridian";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { api } from "@/lib/api/endpoints";
import { fill, formatDateTime } from "@/lib/incidents/format";
import { getMessages } from "@/messages";

const t = getMessages().accessLog;

type Filter = CustodyAction | "all";

/** The custody log, newest first, with the whole hash chain re-checked on each load. */
const m = getMessages();

/** Roles and yes/no read as words; everything else as stored. */
function fieldValue(key: string, v: string | boolean) {
  if (typeof v === "boolean") return v ? t.yes : t.no;
  if (/Role$/.test(key) && v in m.roles) return m.roles[v as keyof typeof m.roles];
  return v;
}

/** One line for the table: the first thing the entry is about, shortened. */
function summary(e: AccessLogEntry) {
  const [key, v] = Object.entries(e.subject)[0] ?? [];
  if (!key || v === undefined) return "";
  // Start and end of an ID: IDs made in sequence often share their first characters.
  const value =
    typeof v === "string" && /Id$/.test(key) && v.length > 12
      ? `${v.slice(0, 4)}…${v.slice(-4)}`
      : fieldValue(key, v);
  return `${t.fields[key] ?? key} ${value}`;
}

export function AccessLog() {
  const id = useId();
  const [filter, setFilter] = useState<Filter>("all");
  const [items, setItems] = useState<AccessLogEntry[] | null>(null);
  const [chain, setChain] = useState<ListAccessLogResponse["chain"] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<AccessLogEntry | null>(null);

  useEffect(() => {
    let current = true;
    api.accessLog.list({ action: filter === "all" ? undefined : filter, limit: 50 }).then(
      (res) => {
        if (!current) return;
        setItems(res.data.items);
        setChain(res.data.chain);
        setCursor(res.data.nextCursor);
      },
      () => current && setError(t.loadFailed),
    );
    return () => {
      current = false;
    };
  }, [filter]);

  async function more() {
    if (!cursor) return;
    try {
      const res = await api.accessLog.list({
        action: filter === "all" ? undefined : filter,
        limit: 50,
        cursor,
      });
      setItems((prev) => [...(prev ?? []), ...res.data.items]);
      setCursor(res.data.nextCursor);
    } catch {
      setError(t.loadFailed);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {error && <Banner tone="error">{error}</Banner>}
      {chain &&
        (chain.ok ? (
          <Banner tone="info">{fill(t.chainOk, { n: chain.entries })}</Banner>
        ) : (
          <Banner tone="error">
            {fill(t.chainBroken, { seq: chain.failedSeq, reason: t.reasons[chain.reason] })}
          </Banner>
        ))}
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={id}>{t.filter}</Label>
        <Select
          value={filter}
          onValueChange={(v) => {
            setItems(null);
            setFilter(v as Filter);
          }}
        >
          <SelectTrigger id={id} className="w-64">
            <SelectValue />
          </SelectTrigger>
          <SelectContent position="popper">
            <SelectItem value="all">{t.all}</SelectItem>
            <SelectSeparator />
            {CustodyAction.options.map((a) => (
              <SelectItem key={a} value={a}>
                {t.actions[a]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {/* A failed first load shows only the error, not loading rows that never finish. */}
      {!(error && items === null) && (
        <div className="overflow-x-auto rounded-xl border border-line bg-surface">
          <Table aria-label={t.title}>
            <TableHeader>
              <TableRow>
                <TableHead>{t.when}</TableHead>
                <TableHead>{t.who}</TableHead>
                <TableHead>{t.what}</TableHead>
                <TableHead>{t.subject}</TableHead>
                <TableHead>{t.fingerprint}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items === null
                ? [0, 1, 2, 3].map((i) => (
                    <TableRow key={i}>
                      <TableCell colSpan={5}>
                        <Skeleton className="h-6 w-full" />
                      </TableCell>
                    </TableRow>
                  ))
                : items.map((e) => (
                    <TableRow key={e.seq} data-testid="log-row" className={rowClickable}>
                      <TableCell className="text-sm whitespace-nowrap tabular-nums">
                        <RowButton label={fill(t.open, { seq: e.seq })} onClick={() => setOpen(e)}>
                          {formatDateTime(e.at)}
                        </RowButton>
                      </TableCell>
                      <TableCell className="max-w-44 truncate text-sm">
                        {e.actor?.displayName ?? t.system}
                      </TableCell>
                      <TableCell className="max-w-60 truncate text-sm font-medium">
                        {t.actions[e.action]}
                      </TableCell>
                      <TableCell className="max-w-64 truncate text-sm text-ink-2">
                        {summary(e)}
                      </TableCell>
                      <TableCell className="font-mono text-xs whitespace-nowrap text-ink-2">
                        {e.hash.slice(0, 12)}…
                      </TableCell>
                    </TableRow>
                  ))}
            </TableBody>
          </Table>
        </div>
      )}
      {open && (
        <DetailsDialog
          open
          onOpenChange={(o) => !o && setOpen(null)}
          title={fill(t.entryTitle, { seq: open.seq })}
          description={t.entryHelp}
          rows={[
            { label: t.when, value: formatDateTime(open.at) },
            { label: t.who, value: open.actor?.displayName ?? t.system },
            { label: t.what, value: t.actions[open.action] },
            ...Object.entries(open.subject).map(([k, v]) => ({
              label: t.fields[k] ?? k,
              value: fieldValue(k, v),
              mono: typeof v === "string" && /Id$|sha256/.test(k),
            })),
            { label: t.fingerprint, value: open.hash, mono: true },
          ]}
        >
          {typeof open.subject.incidentId === "string" && (
            <Button asChild variant="outline">
              <Link href={`/dashboard/incidents/${open.subject.incidentId}`}>{t.openIncident}</Link>
            </Button>
          )}
        </DetailsDialog>
      )}
      {items?.length === 0 && <p className="text-sm text-ink-2">{t.empty}</p>}
      {cursor && (
        <Button variant="outline" className="self-start" onClick={() => void more()}>
          {t.more}
        </Button>
      )}
    </div>
  );
}
