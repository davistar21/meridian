import type { Ward } from "@meridian/core";
import { asc, eq } from "drizzle-orm";
import type { Db } from "../db/connect";
import { lgas, wards } from "../db/schema";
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
