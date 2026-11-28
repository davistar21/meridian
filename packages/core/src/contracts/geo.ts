import { z } from "zod";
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
