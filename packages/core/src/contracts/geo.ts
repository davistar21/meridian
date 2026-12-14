import { z } from "zod";
import { PlaceKind } from "../enums";
import { Id, LatLng } from "../primitives";

export const State = z.object({ id: Id, code: z.string(), name: z.string() });
export const Lga = z.object({ id: Id, stateId: Id, code: z.string(), name: z.string() });
export const Ward = z.object({
  id: Id,
  lgaId: Id,
  code: z.string(),
  name: z.string(),
  centroid: LatLng,
});
export const PollingUnit = z.object({
  id: Id,
  wardId: Id,
  code: z.string(),
  name: z.string(),
  location: LatLng,
});
export type State = z.infer<typeof State>;
export type Lga = z.infer<typeof Lga>;
export type Ward = z.infer<typeof Ward>;
export type PollingUnit = z.infer<typeof PollingUnit>;

/** GET /api/geo/states */
export const ListStatesResponse = z.object({ items: z.array(State) });

/** GET /api/geo/lgas?stateId= */
export const ListLgasQuery = z.object({ stateId: Id });
export const ListLgasResponse = z.object({ items: z.array(Lga) });

/** GET /api/geo/wards?lgaId=  (the sample endpoint everyone copies) */
export const ListWardsQuery = z.object({ lgaId: Id });
export const ListWardsResponse = z.object({ items: z.array(Ward) });

/** GET /api/geo/polling-units?wardId= */
export const ListPollingUnitsQuery = z.object({ wardId: Id });
export const ListPollingUnitsResponse = z.object({ items: z.array(PollingUnit) });

/**
 * A place a report can be about (PRD v0.4): a polling unit or a collation
 * centre. `code` is INEC's code for polling units ("24-15-03-012") and the
 * CSO's own code for collation centres.
 */
export const Place = z.object({
  id: Id,
  kind: PlaceKind,
  code: z.string().min(1),
  name: z.string().min(1),
  wardId: Id,
  location: LatLng,
});
export type Place = z.infer<typeof Place>;

/**
 * GET /api/geo/places?wardId=&q=&kind=
 * The capture screen's place picker: places inside one ward, searchable by
 * name or code. Public (no session): place names are public INEC data.
 */
export const SearchPlacesQuery = z.object({
  wardId: Id,
  q: z.string().trim().min(1).max(80).optional(),
  kind: PlaceKind.optional(),
});
export type SearchPlacesQuery = z.infer<typeof SearchPlacesQuery>;
export const SearchPlacesResponse = z.object({ items: z.array(Place) });
export type SearchPlacesResponse = z.infer<typeof SearchPlacesResponse>;

/**
 * GET /api/geo/locate?lat=&lng=
 * Nearest polling unit and its ward, so the capture screen can show
 * "you're at Demo Polling Unit 4". distanceM is the straight-line distance
 * in metres between the point and the polling unit.
 */
export const LocateQuery = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
});
export const LocateResponse = z.object({
  pollingUnit: PollingUnit,
  ward: Ward,
  distanceM: z.number().nonnegative(),
});
export type LocateResponse = z.infer<typeof LocateResponse>;

/** INEC delimitation code for a polling unit: state-LGA-ward-unit, e.g. 24-05-09-012. */
export const PollingUnitCode = z.string().regex(/^\d{2}-\d{2}-\d{2}-\d{3}$/);

/** Rows per import request; the screen sends a big file in several requests. */
export const POLLING_UNIT_IMPORT_MAX_ROWS = 2000;

export const PollingUnitImportRow = z.object({
  code: PollingUnitCode,
  name: z.string().trim().min(1).max(200),
  wardName: z.string().trim().min(1).max(120),
  lgaName: z.string().trim().min(1).max(120),
  stateName: z.string().trim().min(1).max(120),
  // Nigeria's bounding box, so swapped or missing coordinates are caught.
  lat: z.number().min(4).max(14),
  lng: z.number().min(2.5).max(15),
});
export type PollingUnitImportRow = z.infer<typeof PollingUnitImportRow>;

/** POST /api/geo/polling-units/import (admin). dryRun counts without writing. */
export const ImportPollingUnitsRequest = z.object({
  rows: z.array(PollingUnitImportRow).min(1).max(POLLING_UNIT_IMPORT_MAX_ROWS),
  dryRun: z.boolean().default(false),
});
export type ImportPollingUnitsRequest = z.infer<typeof ImportPollingUnitsRequest>;

export const ImportPollingUnitsResponse = z.object({
  dryRun: z.boolean(),
  newStates: z.number().int(),
  newLgas: z.number().int(),
  newWards: z.number().int(),
  newPollingUnits: z.number().int(),
  updatedPollingUnits: z.number().int(),
  unchangedPollingUnits: z.number().int(),
});
export type ImportPollingUnitsResponse = z.infer<typeof ImportPollingUnitsResponse>;
