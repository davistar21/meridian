"use client";

import { CustodyAction, type AccessLogEntry, type ListAccessLogResponse } from "@meridian/core";
import { useEffect, useId, useState } from "react";
import { Banner } from "@/components/meridian";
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
export function AccessLog() {
  const id = useId();
  const [filter, setFilter] = useState<Filter>("all");
  const [items, setItems] = useState<AccessLogEntry[] | null>(null);
  const [chain, setChain] = useState<ListAccessLogResponse["chain"] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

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
                    <TableRow key={e.seq} data-testid="log-row">
                      <TableCell className="text-sm whitespace-nowrap tabular-nums">
                        {formatDateTime(e.at)}
                      </TableCell>
                      <TableCell className="text-sm">{e.actor?.displayName ?? t.system}</TableCell>
                      <TableCell className="text-sm font-medium">{t.actions[e.action]}</TableCell>
                      <TableCell className="max-w-80 font-mono text-xs break-all text-ink-2">
                        {Object.entries(e.subject)
                          .map(([k, v]) => `${k}: ${String(v)}`)
                          .join(" · ")}
                      </TableCell>
                      <TableCell className="font-mono text-xs text-ink-2" title={e.hash}>
                        {e.hash.slice(0, 12)}…
                      </TableCell>
                    </TableRow>
                  ))}
            </TableBody>
          </Table>
        </div>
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
