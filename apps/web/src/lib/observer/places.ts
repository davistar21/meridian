import type { Place } from "@meridian/core";
import { api } from "@/lib/api/endpoints";
import { idb, KV } from "./idb";
import { openJson, sealJson, type Sealed } from "./vault";

const keyFor = (wardId: string) => `places:${wardId}`;

/**
 * The ward's places, from the network when there's signal, otherwise the
 * last copy kept on the phone. The copy is sealed with the PIN key: a list
 * of polling units would otherwise say which ward this observer covers.
 */
export async function loadWardPlaces(key: CryptoKey, wardId: string): Promise<Place[]> {
  try {
    const items = (await api.geo.places({ wardId })).data.items;
    await idb.put(KV, await sealJson(key, items), keyFor(wardId));
    return items;
  } catch (err) {
    const sealed = await idb.get<Sealed>(KV, keyFor(wardId));
    if (sealed) return openJson<Place[]>(key, sealed);
    throw err;
  }
}

/** Places in every ward this observer covers (one credential per ward). */
export async function loadPlaces(key: CryptoKey, wardIds: readonly string[]): Promise<Place[]> {
  return (await Promise.all(wardIds.map((w) => loadWardPlaces(key, w)))).flat();
}
