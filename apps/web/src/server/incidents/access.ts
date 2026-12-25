import {
  PRECISE_LOCATION_ROLES,
  type LatLng,
  type LivenessResult,
  type LocationView,
  type Role,
} from "@meridian/core";

/**
 * The privacy rule from PRD §7 and F3: only vetted analysts and legal officers
 * may see precise GPS. Every other staff role gets the ward centroid instead.
 * Keep every location-shaped response going through this module; there must be
 * exactly one place that decides, so the rule is testable for every role.
 */
export function canSeePreciseLocation(role: Role): boolean {
  return PRECISE_LOCATION_ROLES.includes(role);
}

/** Media URLs follow the same privilege as precise location. */
export function canViewMedia(role: Role): boolean {
  return canSeePreciseLocation(role);
}

export interface LocationInput {
  wardId: string;
  centroid: LatLng;
  point: LatLng;
  accuracyM: number;
}

/** One function, two shapes: exact point or ward centroid, never both. */
export function locationViewFor(role: Role, input: LocationInput): LocationView {
  if (canSeePreciseLocation(role)) {
    return {
      precision: "exact",
      wardId: input.wardId,
      point: input.point,
      accuracyM: input.accuracyM,
    };
  }
  return { precision: "ward", wardId: input.wardId, centroid: input.centroid };
}

/**
 * Metres from the report's place, only for roles that may see the point itself.
 * Two exact distances from known points give the location away. Undefined
 * (not null) for the rest: null means "no GPS fix".
 */
export function placeDistanceFor(role: Role, metres: number | null): number | null | undefined {
  if (!canSeePreciseLocation(role)) return undefined;
  return metres === null ? null : Math.round(metres);
}

/**
 * The context check's wording and score hold the distance from the ward's
 * centre. Other roles keep its verdict and lose both.
 */
export function livenessFor(role: Role, liveness: LivenessResult | null): LivenessResult | null {
  if (!liveness || canSeePreciseLocation(role)) return liveness;
  return {
    ...liveness,
    signals: liveness.signals.map((s) =>
      s.name === "context"
        ? { ...s, score: null, detail: "Details are for vetted analysts and legal officers." }
        : s,
    ),
  };
}

/** Null the URL for anyone not allowed to fetch the media. */
export function mediaUrlFor(role: Role, url: string | null): string | null {
  return canViewMedia(role) ? url : null;
}
