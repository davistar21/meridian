import { PRECISE_LOCATION_ROLES, Role, type Role as RoleType } from "@meridian/core";
import { describe, expect, it } from "vitest";
import { canSeePreciseLocation, canViewMedia, locationViewFor, mediaUrlFor } from "./access";

const ALL_ROLES = Role.options;

const location = {
  wardId: "00000000-0000-4000-8000-000000000101",
  centroid: { lat: 6.5, lng: 3.4 },
  point: { lat: 6.5001, lng: 3.4001 },
  accuracyM: 8,
};

describe("canSeePreciseLocation", () => {
  it.each(ALL_ROLES)("%s gets the documented precision", (role) => {
    expect(canSeePreciseLocation(role)).toBe(PRECISE_LOCATION_ROLES.includes(role));
  });

  it("allows exactly the vetted analyst and legal roles", () => {
    expect(ALL_ROLES.filter(canSeePreciseLocation).sort()).toEqual(["legal", "vetted_analyst"]);
  });
});

describe("canViewMedia", () => {
  it.each(ALL_ROLES)("%s follows the location privilege", (role) => {
    expect(canViewMedia(role)).toBe(canSeePreciseLocation(role));
  });
});

describe("locationViewFor", () => {
  it.each(ALL_ROLES)("%s gets one consistent shape", (role: RoleType) => {
    const view = locationViewFor(role, location);
    expect(view.wardId).toBe(location.wardId);
    if (canSeePreciseLocation(role)) {
      expect(view.precision).toBe("exact");
      expect(view).toHaveProperty("point", location.point);
      expect(view).toHaveProperty("accuracyM", location.accuracyM);
      expect(view).not.toHaveProperty("centroid");
    } else {
      expect(view.precision).toBe("ward");
      expect(view).toHaveProperty("centroid", location.centroid);
      expect(view).not.toHaveProperty("point");
      expect(view).not.toHaveProperty("accuracyM");
    }
  });
});

describe("mediaUrlFor", () => {
  const url = "https://media.example.invalid/evidence/report-1.mp4";

  it.each(ALL_ROLES)("%s gets media only when allowed", (role) => {
    expect(mediaUrlFor(role, url)).toBe(canViewMedia(role) ? url : null);
  });

  it("keeps a missing URL missing", () => {
    expect(mediaUrlFor("vetted_analyst", null)).toBeNull();
    expect(mediaUrlFor("volunteer", null)).toBeNull();
  });
});
