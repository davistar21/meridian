import type { Place, SearchPlacesQuery } from "@meridian/core";

/**
 * Synthetic places for the demo ward until GET /api/geo/places exists.
 * Names and codes are made up; real ones come from INEC's polling-unit list
 * and the CSO's collation plan.
 */
const WARD = "00000000-0000-4000-8000-0000000000a3";

const place = (
  n: number,
  kind: Place["kind"],
  code: string,
  name: string,
  lat: number,
  lng: number,
): Place => ({
  id: `00000000-0000-4000-8000-0000000d${String(n).padStart(4, "0")}`,
  kind,
  code,
  name,
  wardId: WARD,
  location: { lat, lng },
});

const PLACES: Place[] = [
  place(1, "polling_unit", "24-07-03-004", "Demo PU 004, Community Primary School", 6.501, 3.351),
  place(2, "polling_unit", "24-07-03-012", "Demo PU 012, Town Hall", 6.503, 3.354),
  place(3, "polling_unit", "24-07-03-019", "Demo PU 019, Market Square", 6.506, 3.349),
  place(4, "polling_unit", "24-07-03-027", "Demo PU 027, Health Centre", 6.509, 3.357),
  place(5, "ward_collation", "24-07-03-WC", "Demo ward collation centre", 6.504, 3.352),
];

/**
 * Any ward gets the same five demo places (ids made unique per ward), so a
 * phone enrolled into a real seeded ward still has places to pick from.
 */
export function searchPlaces(query: SearchPlacesQuery) {
  const q = query.q?.toLowerCase();
  const items = PLACES.map((p) =>
    p.wardId === query.wardId
      ? p
      : { ...p, id: wardScoped(p.id, query.wardId), wardId: query.wardId },
  )
    .filter((p) => !query.kind || p.kind === query.kind)
    .filter((p) => !q || p.name.toLowerCase().includes(q) || p.code.toLowerCase().includes(q));
  return { items };
}

/** A stable, valid UUID for a demo place inside another ward. */
function wardScoped(placeId: string, wardId: string) {
  return `${wardId.slice(0, 24)}${placeId.slice(24)}`;
}

const STATE = "00000000-0000-4000-8000-0000000000a1";
const LGA = "00000000-0000-4000-8000-0000000000a2";

export const listStates = () => ({ items: [{ id: STATE, code: "LA", name: "Demo State" }] });
export const listLgas = (stateId: string) => ({
  items: stateId === STATE ? [{ id: LGA, stateId, code: "LA-07", name: "Demo LGA" }] : [],
});
export const listWards = (lgaId: string) => ({
  items:
    lgaId === LGA
      ? [
          {
            id: WARD,
            lgaId,
            code: "LA-07-03",
            name: "Demo Ward 3",
            centroid: { lat: 6.504, lng: 3.352 },
          },
          {
            id: "00000000-0000-4000-8000-0000000000a4",
            lgaId,
            code: "LA-07-04",
            name: "Demo Ward 4",
            centroid: { lat: 6.52, lng: 3.37 },
          },
        ]
      : [],
});
