import { SearchPlacesQuery, SearchPlacesResponse } from "@meridian/core";
import { getDb } from "@/server/db/client";
import { searchPlaces } from "@/server/geo/service";
import { parseQuery, route } from "@/server/http/route";

/**
 * GET /api/geo/places?wardId=&q=&kind= - the observer app's place picker.
 * No session: observers never sign in, and polling units are public INEC data.
 */
export const GET = route(async ({ req }) => {
  const query = parseQuery(req, SearchPlacesQuery);
  return SearchPlacesResponse.parse({ items: await searchPlaces(getDb(), query) });
});
