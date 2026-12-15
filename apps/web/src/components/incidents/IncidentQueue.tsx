"use client";

import {
  IncidentType,
  ReviewOutcome,
  type IncidentSummary,
  type ListIncidentsQuery,
} from "@meridian/core";
import { DownloadIcon, RefreshCwIcon } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useState } from "react";
import { Banner, rowClickable, StatusBadge } from "@/components/meridian";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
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
import { ApiRequestError } from "@/lib/api/client";
import { api } from "@/lib/api/endpoints";
import { fill, formatDateTime, formatTime, needsReview } from "@/lib/incidents/format";
import { cn } from "@/lib/utils";
import { getMessages } from "@/messages";

const m = getMessages();
const t = m.queue;
const REFRESH_MS = 15_000;

type ReviewFilter = NonNullable<ListIncidentsQuery["review"]> | "all" | "duress" | "multi";
type TypeFilter = IncidentType | "all";

type State =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "ready"; items: IncidentSummary[]; mocked: boolean; at: Date };

/** Applied here rather than on the server so the counts strip sees every incident. */
function matches(i: IncidentSummary, view: ReviewFilter) {
  switch (view) {
    case "all":
      return true;
    case "needs_review":
      return needsReview(i);
    case "duress":
      return i.duress;
    case "multi":
      return i.multiWitness;
    default:
      return !needsReview(i) && i.latestReview?.outcome === view;
  }
}

/**
 * The situation room's work list. Refreshes every 15 seconds while the tab is
 * visible; the server sets the order (duress, witnesses, oldest).
 */
export function IncidentQueue() {
  const ids = { review: useId(), type: useId() };
  const [review, setReview] = useState<ReviewFilter>("needs_review");
  const [type, setType] = useState<TypeFilter>("all");
  const [state, setState] = useState<State>({ kind: "loading" });

  // Bumped by the refresh and retry buttons to load again now.
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let current = true;
    async function load() {
      try {
        const res = await api.incidents.list({
          type: type === "all" ? undefined : type,
          limit: 100,
        });
        if (!current) return;
        setState({ kind: "ready", items: res.data.items, mocked: res.mocked, at: new Date() });
      } catch (err) {
        if (!current) return;
        const message =
          err instanceof ApiRequestError && err.kind === "contract"
            ? t.contractFailed
            : t.loadFailed;
        // Keep showing the last good list when a background refresh fails.
        setState((prev) => (prev.kind === "ready" ? prev : { kind: "error", message }));
      }
    }
    void load();
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, REFRESH_MS);
    return () => {
      current = false;
      clearInterval(timer);
    };
  }, [type, tick]);

  function changeType(apply: () => void) {
    apply();
    setState({ kind: "loading" });
  }

  const all = state.kind === "ready" ? state.items : [];
  const shown = all.filter((i) => matches(i, review));
  const counts = {
    needs_review: all.filter(needsReview).length,
    duress: all.filter((i) => i.duress).length,
    multi: all.filter((i) => i.multiWitness).length,
    legal: all.filter((i) => matches(i, "legal")).length,
  };

  return (
    <div className="flex flex-col gap-5">
      {/* One panel, four counts. Each is a filter; pressing it again shows everything. */}
      <div
        role="group"
        aria-label={t.summaryLabel}
        className="grid grid-cols-2 overflow-hidden rounded-xl border border-line bg-surface lg:grid-cols-4"
      >
        {(
          [
            ["needs_review", t.needsReview],
            ["duress", t.duress],
            ["multi", t.multiWitness],
            ["legal", m.outcomes.legal],
          ] as const
        ).map(([view, label], index) => (
          <button
            key={view}
            type="button"
            aria-pressed={review === view}
            onClick={() => setReview(review === view ? "all" : view)}
            className={cn(
              "flex cursor-pointer flex-col items-start gap-2 px-5 py-4 text-left transition-colors duration-150 outline-none hover:bg-line-soft focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-inset",
              index % 2 === 1 && "border-l border-line",
              index > 1 && "max-lg:border-t lg:border-l",
              review === view && "bg-primary-50 hover:bg-primary-50",
            )}
          >
            <span
              className={cn(
                "text-sm",
                review === view ? "font-semibold text-primary-700" : "text-ink-2",
              )}
            >
              {label}
            </span>
            <span
              className={cn(
                "font-serif text-4xl leading-none font-semibold tabular-nums",
                view === "duress" && counts.duress > 0 && "text-duress",
                review === view && view !== "duress" && "text-primary-700",
              )}
            >
              {state.kind === "ready" ? counts[view] : "–"}
            </span>
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-end gap-3 sm:gap-4">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={ids.review}>{t.filterReview}</Label>
          <Select value={review} onValueChange={(v) => setReview(v as ReviewFilter)}>
            <SelectTrigger id={ids.review} className="w-40 sm:w-48">
              <SelectValue />
            </SelectTrigger>
            <SelectContent position="popper">
              <SelectItem value="needs_review">{t.needsReview}</SelectItem>
              <SelectItem value="all">{t.all}</SelectItem>
              <SelectItem value="duress">{t.duress}</SelectItem>
              <SelectItem value="multi">{t.multiWitness}</SelectItem>
              <SelectSeparator />
              {ReviewOutcome.options.map((o) => (
                <SelectItem key={o} value={o}>
                  {m.outcomes[o]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={ids.type}>{t.filterType}</Label>
          <Select value={type} onValueChange={(v) => changeType(() => setType(v as TypeFilter))}>
            <SelectTrigger id={ids.type} className="w-44 sm:w-56">
              <SelectValue />
            </SelectTrigger>
            <SelectContent position="popper">
              <SelectItem value="all">{t.allTypes}</SelectItem>
              <SelectSeparator />
              {IncidentType.options.map((o) => (
                <SelectItem key={o} value={o}>
                  {m.incidentTypes[o]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="ml-auto flex items-center gap-3 text-sm text-ink-2">
          {state.kind === "ready" && state.mocked && <StatusBadge kind="mock" />}
          {state.kind === "ready" && (
            <span aria-live="polite">{fill(t.updated, { time: formatTime(state.at) })}</span>
          )}
          {/* Mock data lives in the browser, so there is no file to download. */}
          {state.kind === "ready" && !state.mocked && <ExportMenu type={type} />}
          <Button variant="outline" size="sm" onClick={() => setTick((n) => n + 1)}>
            <RefreshCwIcon aria-hidden="true" />
            {t.refresh}
          </Button>
        </div>
      </div>

      {state.kind === "error" && (
        <Banner tone="error">
          {state.message}{" "}
          <button
            type="button"
            className="font-semibold underline"
            onClick={() => {
              setState({ kind: "loading" });
              setTick((n) => n + 1);
            }}
          >
            {m.common.retry}
          </button>
        </Banner>
      )}

      {state.kind === "ready" && shown.length === 0 ? (
        <Empty className="border border-dashed border-line">
          <EmptyHeader>
            <EmptyTitle>{t.emptyTitle}</EmptyTitle>
            <EmptyDescription>
              {review === "needs_review" && type === "all" ? t.emptyNeedsReview : t.emptyFiltered}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        state.kind !== "error" && (
          <>
            {/* Phones get a card per incident; the table needs about 900px. */}
            <ul className="flex flex-col gap-2 md:hidden" aria-busy={state.kind === "loading"}>
              {state.kind === "loading"
                ? [0, 1, 2].map((i) => (
                    <li key={i}>
                      <Skeleton className="h-24 w-full rounded-xl" />
                    </li>
                  ))
                : shown.map((i) => <QueueCard key={i.id} incident={i} />)}
            </ul>
            <Table
              aria-label={t.tableLabel}
              aria-busy={state.kind === "loading"}
              className="text-[15px] max-md:hidden"
            >
              <TableHeader>
                <TableRow>
                  <TableHead>{t.place}</TableHead>
                  <TableHead>{t.type}</TableHead>
                  <TableHead className="text-right">{t.witnesses}</TableHead>
                  <TableHead>{t.flags}</TableHead>
                  <TableHead>{t.review}</TableHead>
                  <TableHead className="text-right">{t.lastReport}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {state.kind === "loading"
                  ? [0, 1, 2, 3].map((i) => (
                      <TableRow key={i}>
                        {[0, 1, 2, 3, 4, 5].map((c) => (
                          <TableCell key={c}>
                            <Skeleton className="h-5 w-full" />
                          </TableCell>
                        ))}
                      </TableRow>
                    ))
                  : shown.map((i) => <QueueRow key={i.id} incident={i} />)}
              </TableBody>
            </Table>
          </>
        )
      )}
    </div>
  );
}

function QueueRow({ incident: i }: { incident: IncidentSummary }) {
  return (
    <TableRow
      data-testid="incident-row"
      data-duress={i.duress || undefined}
      className={cn(rowClickable, i.duress && "bg-duress-soft/60 hover:bg-duress-soft")}
    >
      <TableCell className="max-w-80 py-3">
        {/* The link's hit area covers the whole row. */}
        <Link
          href={`/dashboard/incidents/${i.id}`}
          className="block truncate font-semibold text-ink after:absolute after:inset-0 after:content-[''] focus-visible:outline-none focus-visible:after:rounded-md focus-visible:after:ring-3 focus-visible:after:ring-ring/50"
        >
          {i.place?.name ?? t.noPlace}
        </Link>
        {i.place && (
          <div className="truncate text-[13px] text-ink-2">
            {m.placeKinds[i.place.kind]} <span className="font-mono">{i.place.code}</span>
          </div>
        )}
      </TableCell>
      <TableCell className="max-w-48 truncate">{m.incidentTypes[i.type]}</TableCell>
      <TableCell className="text-right tabular-nums">{i.witnessCount}</TableCell>
      <TableCell>
        <div className="flex flex-wrap gap-1.5">
          {i.duress && <StatusBadge kind="duress" />}
          {i.multiWitness && <StatusBadge kind="multiWitness" />}
          {i.collusionFlag && <StatusBadge kind="flag">{t.collusion}</StatusBadge>}
        </div>
      </TableCell>
      <TableCell>
        <ReviewState incident={i} />
        {(i.reportsSinceReview ?? 0) > 0 && i.latestReview && (
          <div className="mt-1 text-xs text-ink-2">
            {fill(t.newSince, { n: i.reportsSinceReview ?? 0 })}
          </div>
        )}
      </TableCell>
      <TableCell className="text-right whitespace-nowrap tabular-nums">
        {formatDateTime(i.lastReportAt)}
      </TableCell>
    </TableRow>
  );
}

function ReviewState({ incident: i }: { incident: IncidentSummary }) {
  return needsReview(i) ? (
    <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary-700">
      <span aria-hidden="true" className="size-2 rounded-full bg-primary" />
      {t.needsReview}
    </span>
  ) : (
    <Badge variant="outline">{i.latestReview && m.outcomes[i.latestReview.outcome]}</Badge>
  );
}

function QueueCard({ incident: i }: { incident: IncidentSummary }) {
  return (
    <li
      data-testid="incident-card"
      data-duress={i.duress || undefined}
      className={cn(
        "relative rounded-xl border border-line bg-surface p-3 has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-primary",
        i.duress && "border-duress/40 bg-duress-soft/60",
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          {/* The whole card is the link's hit area. */}
          <Link
            href={`/dashboard/incidents/${i.id}`}
            className="block truncate font-semibold text-ink outline-none after:absolute after:inset-0"
          >
            {i.place?.name ?? t.noPlace}
          </Link>
          <div className="text-sm">{m.incidentTypes[i.type]}</div>
        </div>
        <ReviewState incident={i} />
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-ink-2">
        {i.duress && <StatusBadge kind="duress" />}
        {i.multiWitness && <StatusBadge kind="multiWitness" />}
        {i.collusionFlag && <StatusBadge kind="flag">{t.collusion}</StatusBadge>}
        <span className="ml-auto tabular-nums">
          {fill(t.cardMeta, { n: i.witnessCount, time: formatDateTime(i.lastReportAt) })}
        </span>
      </div>
    </li>
  );
}

/** Files for other tools. Same rules as the screen: the server picks the precision. */
function ExportMenu({ type }: { type: TypeFilter }) {
  const href = (format: "csv" | "geojson") => {
    const q = new URLSearchParams({ format });
    if (type !== "all") q.set("type", type);
    return `/api/incidents/export?${q.toString()}`;
  };
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm">
          <DownloadIcon aria-hidden="true" />
          {t.export.button}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72">
        <DropdownMenuLabel className="font-normal text-ink-2">
          {type === "all"
            ? t.export.scopeAll
            : fill(t.export.scopeType, { type: m.incidentTypes[type] })}
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <a href={href("csv")} download>
            <span className="flex flex-col">
              <span>{t.export.csv}</span>
              <span className="text-xs text-ink-2">{t.export.csvHint}</span>
            </span>
          </a>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <a href={href("geojson")} download>
            <span className="flex flex-col">
              <span>{t.export.geojson}</span>
              <span className="text-xs text-ink-2">{t.export.geojsonHint}</span>
            </span>
          </a>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
