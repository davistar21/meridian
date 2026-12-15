import { ListIncidentsQuery } from "@meridian/core";
import { z } from "zod";
import { requireRole, STAFF } from "@/server/auth/session";
import { getDb } from "@/server/db/client";
import { parseQuery, route } from "@/server/http/route";
import {
  collectIncidents,
  EXPORT_FORMATS,
  rowsToCsv,
  rowsToGeoJson,
  toExportRows,
} from "@/server/integrations/export";

const ExportQuery = ListIncidentsQuery.omit({ cursor: true, limit: true }).extend({
  format: z.enum(EXPORT_FORMATS).default("csv"),
});

/** GET /api/incidents/export?format=csv|geojson - the queue's filters, as a file. */
export const GET = route(async ({ req }) => {
  const db = getDb();
  const session = await requireRole(req, db, STAFF);
  const { format, ...filters } = parseQuery(req, ExportQuery);
  const rows = await toExportRows(db, await collectIncidents(db, filters, session));
  const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");
  if (format === "geojson") {
    return new Response(JSON.stringify(rowsToGeoJson(rows)), {
      headers: {
        "content-type": "application/geo+json",
        "content-disposition": `attachment; filename="meridian-incidents-${stamp}.geojson"`,
      },
    });
  }
  // A byte-order mark so Excel opens the file as UTF-8 (ward names have accents).
  return new Response("\uFEFF" + rowsToCsv(rows), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="meridian-incidents-${stamp}.csv"`,
    },
  });
});
