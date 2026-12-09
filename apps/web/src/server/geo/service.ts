import type {
  Lga,
  LocateResponse,
  Place,
  PollingUnit,
  SearchPlacesQuery,
  State,
  Ward,
} from "@meridian/core";
import { and, asc, eq, ilike, or, sql } from "drizzle-orm";
import type { Db } from "../db/connect";
import { lgas, pollingUnits, states, wards } from "../db/schema";
import { notFound } from "../http/errors";

/**
 * THE PATTERN TO COPY: services are plain functions that take a Db and
 * validated input, return contract-shaped data, and throw ApiError.
 * No Request, no Next.js, so they're easy to test.
 */
export async function listWards(db: Db, lgaId: string): Promise<Ward[]> {
  const [lga] = await db.select({ id: lgas.id }).from(lgas).where(eq(lgas.id, lgaId));
  if (!lga) throw notFound("LGA");

  const rows = await db
    .select({
      id: wards.id,
      lgaId: wards.lgaId,
      code: wards.code,
      name: wards.name,
      centroid: wards.centroid,
    })
    .from(wards)
    .where(eq(wards.lgaId, lgaId))
    .orderBy(asc(wards.code));

  return rows.map((r) => ({ ...r, centroid: { lat: r.centroid.y, lng: r.centroid.x } }));
}

export async function listStates(db: Db): Promise<State[]> {
  const rows = await db
    .select({ id: states.id, code: states.code, name: states.name })
    .from(states)
    .orderBy(asc(states.code));
  return rows;
}

export async function listLgas(db: Db, stateId: string): Promise<Lga[]> {
  const [state] = await db.select({ id: states.id }).from(states).where(eq(states.id, stateId));
  if (!state) throw notFound("State");

  const rows = await db
    .select({ id: lgas.id, stateId: lgas.stateId, code: lgas.code, name: lgas.name })
    .from(lgas)
    .where(eq(lgas.stateId, stateId))
    .orderBy(asc(lgas.code));
  return rows;
}

export async function listPollingUnits(db: Db, wardId: string): Promise<PollingUnit[]> {
  const [ward] = await db.select({ id: wards.id }).from(wards).where(eq(wards.id, wardId));
  if (!ward) throw notFound("Ward");

  const rows = await db
    .select({
      id: pollingUnits.id,
      wardId: pollingUnits.wardId,
      code: pollingUnits.code,
      name: pollingUnits.name,
      location: pollingUnits.location,
    })
    .from(pollingUnits)
    .where(eq(pollingUnits.wardId, wardId))
    .orderBy(asc(pollingUnits.code));

  return rows.map((r) => ({ ...r, location: { lat: r.location.y, lng: r.location.x } }));
}

/**
 * Nearest polling unit and its ward for a point (capture screen: "you're at
 * Demo Polling Unit 4"). The KNN `<->` operator uses the GiST index on
 * polling_units.location; the distance we return is in metres (geography).
 */
export async function locate(db: Db, lat: number, lng: number): Promise<LocateResponse> {
  const point = sql`ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326)`;

  const [nearest] = await db
    .select({
      id: pollingUnits.id,
      wardId: pollingUnits.wardId,
      code: pollingUnits.code,
      name: pollingUnits.name,
      location: pollingUnits.location,
      distanceM:
        sql<number>`ST_Distance(${pollingUnits.location}::geography, ${point}::geography)`.as(
          "distance_m",
        ),
    })
    .from(pollingUnits)
    .orderBy(sql`${pollingUnits.location} <-> ${point}`)
    .limit(1);
  if (!nearest) throw notFound("Polling unit");

  const [ward] = await db
    .select({
      id: wards.id,
      lgaId: wards.lgaId,
      code: wards.code,
      name: wards.name,
      centroid: wards.centroid,
    })
    .from(wards)
    .where(eq(wards.id, nearest.wardId));
  if (!ward) throw notFound("Ward");

  return {
    pollingUnit: {
      id: nearest.id,
      wardId: nearest.wardId,
      code: nearest.code,
      name: nearest.name,
      location: { lat: nearest.location.y, lng: nearest.location.x },
    },
    ward: {
      id: ward.id,
      lgaId: ward.lgaId,
      code: ward.code,
      name: ward.name,
      centroid: { lat: ward.centroid.y, lng: ward.centroid.x },
    },
    distanceM: Number(nearest.distanceM),
  };
}

/**
 * The capture screen's place picker: places in one ward, optionally matching
 * a name or code. Polling units only until collation centres are in the
 * database (see ingest/place.ts), so other kinds return nothing.
 */
export async function searchPlaces(db: Db, query: SearchPlacesQuery): Promise<Place[]> {
  if (query.kind && query.kind !== "polling_unit") return [];
  // Escape LIKE wildcards so a search for "50%" means the text "50%".
  const like = query.q ? `%${query.q.replace(/[\\%_]/g, (c) => `\\${c}`)}%` : null;
  const rows = await db
    .select({
      id: pollingUnits.id,
      wardId: pollingUnits.wardId,
      code: pollingUnits.code,
      name: pollingUnits.name,
      location: pollingUnits.location,
    })
    .from(pollingUnits)
    .where(
      and(
        eq(pollingUnits.wardId, query.wardId),
        like ? or(ilike(pollingUnits.name, like), ilike(pollingUnits.code, like)) : undefined,
      ),
    )
    .orderBy(asc(pollingUnits.code))
    .limit(200);
  return rows.map((r) => ({
    ...r,
    kind: "polling_unit" as const,
    location: { lat: r.location.y, lng: r.location.x },
  }));
}
