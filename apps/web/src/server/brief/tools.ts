import "server-only";
import type { IncidentDetail, IncidentSummary, ReportSummary } from "@meridian/core";
import type { Session } from "../auth/session";
import type { Db } from "../db/connect";
import { getIncident, listIncidents } from "../incidents/service";

/**
 * The assistant's tools. All read-only, all scoped to the incident being
 * reviewed and its place/ward. What they return is deliberately thin: no
 * pseudonyms, no observer coordinates, no media links, no notes. The model
 * sees checks and counts, never who reported.
 */

export interface ToolSpec {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export interface ToolResult {
  /** JSON handed back to the model. */
  data: unknown;
  /** Plain-words line for the analyst's "what it looked at" list. */
  asked: string;
  found: string;
}

const HOUR = 3_600_000;

function report(r: ReportSummary, n: number) {
  return {
    n,
    capturedAt: r.capturedAt,
    captureType: r.captureType,
    observerSaid: r.observerType,
    duress: r.duress,
    gpsMetresFromPlace: r.distanceFromPlaceM ?? null,
    authenticity:
      r.status === "rejected"
        ? "rejected: the file failed its integrity check, so this report is not counted"
        : (r.liveness?.verdict ?? "not analysed yet"),
    classifierSuggestion: r.typeHint
      ? { type: r.typeHint.suggestedType, confidence: r.typeHint.confidence }
      : null,
  };
}

function incident(i: IncidentSummary) {
  return {
    type: i.type,
    place: i.place?.name ?? null,
    witnesses: i.witnessCount,
    reports: i.reportCount,
    duress: i.duress,
    sameDeviceUnderTwoNames: i.collusionFlag,
    firstReportAt: i.firstReportAt,
    lastReportAt: i.lastReportAt,
    reviewed: i.latestReview ? i.latestReview.outcome : "not yet",
  };
}

export function toolSpecs(): ToolSpec[] {
  return [
    {
      name: "get_incident",
      description:
        "The incident under review: type, place, witness count, flags, and one line per report (what the observer said, GPS distance from the place, authenticity verdict, classifier suggestion). Call this first.",
      parameters: { type: "object", properties: {}, additionalProperties: false },
    },
    {
      name: "get_report_checks",
      description:
        "Every automated authenticity check for one report (motion vs sensors, screen photo, context, seen before), with scores and plain-words detail. Use for reports whose verdict is flag or inconclusive.",
      parameters: {
        type: "object",
        properties: {
          n: { type: "integer", minimum: 1, description: "Report number from get_incident" },
        },
        required: ["n"],
        additionalProperties: false,
      },
    },
    {
      name: "place_history",
      description:
        "Other incidents at the same polling unit in the last N days (excluding this one). Repeated incidents at one place matter.",
      parameters: {
        type: "object",
        properties: { days: { type: "integer", minimum: 1, maximum: 30 } },
        required: ["days"],
        additionalProperties: false,
      },
    },
    {
      name: "ward_activity",
      description:
        "Other incidents in the same ward in the last N hours (excluding this one), to see whether this is isolated or part of a pattern.",
      parameters: {
        type: "object",
        properties: { hours: { type: "integer", minimum: 1, maximum: 72 } },
        required: ["hours"],
        additionalProperties: false,
      },
    },
  ];
}

/** Binds the tools to one incident and the analyst's session (their access rules apply). */
export function bindTools(db: Db, session: Session, incidentId: string) {
  let cached: IncidentDetail | undefined;
  const load = async () => (cached ??= await getIncident(db, incidentId, session));

  async function others(query: { placeId?: string; wardId?: string; since: string }) {
    const res = await listIncidents(db, { limit: 50, ...query }, session);
    return res.items.filter((i) => i.id !== incidentId).map(incident);
  }

  /** The model sees at most 10 (the queue's order: duress, witnesses, oldest) plus the total. */
  function capped(items: ReturnType<typeof incident>[]) {
    return { total: items.length, shown: items.slice(0, 10) };
  }

  const run: Record<string, (args: Record<string, unknown>) => Promise<ToolResult>> = {
    async get_incident() {
      const i = await load();
      const reports = i.reports.map((r, k) => report(r, k + 1));
      return {
        data: { ...incident(i), reportList: reports },
        asked: "the incident and its reports",
        found: `${i.reportCount} report${i.reportCount === 1 ? "" : "s"} from ${i.witnessCount} witness${i.witnessCount === 1 ? "" : "es"}`,
      };
    },
    async get_report_checks(args) {
      const i = await load();
      const n = Number(args.n);
      const r = i.reports[n - 1];
      if (!r)
        return { data: { error: `No report ${n}` }, asked: `report ${n}`, found: "no such report" };
      const signals = r.liveness?.signals ?? [];
      return {
        data: { n, verdict: r.liveness?.verdict ?? null, signals },
        asked: `the checks on report ${n}`,
        found: signals.length
          ? signals.map((s) => `${s.name.replace(/_/g, " ")}: ${s.verdict}`).join(", ")
          : "not analysed yet",
      };
    },
    async place_history(args) {
      const i = await load();
      const days = Math.min(30, Math.max(1, Number(args.days) || 7));
      if (!i.place)
        return {
          data: { error: "No place set" },
          asked: "this place's history",
          found: "no place set",
        };
      const since = new Date(Date.now() - days * 24 * HOUR).toISOString();
      const items = await others({ placeId: i.place.id, since });
      return {
        data: { days, incidents: capped(items) },
        asked: `this place, last ${days} days`,
        found: items.length
          ? `${items.length} other incident${items.length === 1 ? "" : "s"}`
          : "nothing else",
      };
    },
    async ward_activity(args) {
      const i = await load();
      const hours = Math.min(72, Math.max(1, Number(args.hours) || 24));
      const since = new Date(Date.now() - hours * HOUR).toISOString();
      const items = await others({ wardId: i.wardId, since });
      return {
        data: { hours, incidents: capped(items) },
        asked: `the ward, last ${hours} hours`,
        found: items.length
          ? `${items.length} other incident${items.length === 1 ? "" : "s"}`
          : "nothing else",
      };
    },
  };

  return {
    load,
    async call(name: string, args: Record<string, unknown>): Promise<ToolResult> {
      const fn = run[name];
      if (!fn)
        return { data: { error: `Unknown tool ${name}` }, asked: name, found: "unknown tool" };
      return fn(args);
    },
  };
}
