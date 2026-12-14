import "server-only";
import type { ImportPollingUnitsResponse, PollingUnitImportRow } from "@meridian/core";
import { inArray, sql } from "drizzle-orm";
import type { Db } from "../db/connect";
import { lgas, pollingUnits, states, wards } from "../db/schema";
import { ApiError } from "../http/errors";

class DryRun extends Error {}

const parts = (code: string) => {
  const [s, l, w] = code.split("-");
  return { state: `${s}`, lga: `${s}-${l}`, ward: `${s}-${l}-${w}` };
};

/**
 * Upserts INEC's polling-unit list by code. States, LGAs and wards are made
 * when first seen (their codes come from the unit code). Each ward touched
 * gets its centroid recomputed from its units, so ward-level points stay true.
 * Existing names and points are updated; nothing is deleted, because incidents
 * point at units.
 */
export async function importPollingUnits(
  db: Db,
  rows: readonly PollingUnitImportRow[],
  dryRun: boolean,
): Promise<ImportPollingUnitsResponse> {
  const seen = new Set<string>();
  for (const r of rows) {
    if (seen.has(r.code)) throw new ApiError("bad_request", `Polling unit ${r.code} appears twice`);
    seen.add(r.code);
  }

  let result: ImportPollingUnitsResponse | null = null;
  try {
    await db.transaction(async (tx) => {
      const pick = <T>(
        key: (r: PollingUnitImportRow) => string,
        value: (r: PollingUnitImportRow) => T,
      ) => [...new Map(rows.map((r) => [key(r), value(r)])).entries()];

      const stateRows = pick(
        (r) => parts(r.code).state,
        (r) => r.stateName,
      );
      const insertedStates = await tx
        .insert(states)
        .values(stateRows.map(([code, name]) => ({ code, name })))
        .onConflictDoNothing({ target: states.code })
        .returning({ id: states.id });
      const stateIds = new Map(
        (
          await tx
            .select({ id: states.id, code: states.code })
            .from(states)
            .where(
              inArray(
                states.code,
                stateRows.map(([c]) => c),
              ),
            )
        ).map((s) => [s.code, s.id]),
      );

      const lgaRows = pick(
        (r) => parts(r.code).lga,
        (r) => r.lgaName,
      );
      const insertedLgas = await tx
        .insert(lgas)
        .values(
          lgaRows.map(([code, name]) => ({
            code,
            name,
            stateId: stateIds.get(code.slice(0, 2)) ?? "",
          })),
        )
        .onConflictDoNothing({ target: lgas.code })
        .returning({ id: lgas.id });
      const lgaIds = new Map(
        (
          await tx
            .select({ id: lgas.id, code: lgas.code })
            .from(lgas)
            .where(
              inArray(
                lgas.code,
                lgaRows.map(([c]) => c),
              ),
            )
        ).map((l) => [l.code, l.id]),
      );

      // A new ward starts at its first unit's point; recomputed below.
      const wardRows = pick(
        (r) => parts(r.code).ward,
        (r) => r,
      );
      const insertedWards = await tx
        .insert(wards)
        .values(
          wardRows.map(([code, r]) => ({
            code,
            name: r.wardName,
            lgaId: lgaIds.get(code.slice(0, 5)) ?? "",
            centroid: { x: r.lng, y: r.lat },
          })),
        )
        .onConflictDoNothing({ target: wards.code })
        .returning({ id: wards.id });
      const wardIds = new Map(
        (
          await tx
            .select({ id: wards.id, code: wards.code })
            .from(wards)
            .where(
              inArray(
                wards.code,
                wardRows.map(([c]) => c),
              ),
            )
        ).map((w) => [w.code, w.id]),
      );

      const before = new Map(
        (
          await tx
            .select({
              code: pollingUnits.code,
              name: pollingUnits.name,
              wardId: pollingUnits.wardId,
              x: sql<number>`st_x(${pollingUnits.location})`,
              y: sql<number>`st_y(${pollingUnits.location})`,
            })
            .from(pollingUnits)
            .where(inArray(pollingUnits.code, [...seen]))
        ).map((p) => [p.code, p]),
      );
      let created = 0;
      let updated = 0;
      let unchanged = 0;
      for (const r of rows) {
        const wardId = wardIds.get(parts(r.code).ward) ?? "";
        const old = before.get(r.code);
        if (!old) created++;
        else if (
          old.name === r.name &&
          old.wardId === wardId &&
          Math.abs(old.x - r.lng) < 1e-7 &&
          Math.abs(old.y - r.lat) < 1e-7
        )
          unchanged++;
        else updated++;
      }

      await tx
        .insert(pollingUnits)
        .values(
          rows.map((r) => ({
            code: r.code,
            name: r.name,
            wardId: wardIds.get(parts(r.code).ward) ?? "",
            location: { x: r.lng, y: r.lat },
          })),
        )
        .onConflictDoUpdate({
          target: pollingUnits.code,
          set: {
            name: sql`excluded.name`,
            wardId: sql`excluded.ward_id`,
            location: sql`excluded.location`,
          },
        });

      const touched = [...new Set(wardIds.values())];
      await tx.execute(sql`
        update ${wards} w set centroid = c.centroid
        from (
          select ward_id, st_centroid(st_collect(location)) as centroid
          from ${pollingUnits}
          where ward_id in ${touched}
          group by ward_id
        ) c
        where w.id = c.ward_id
      `);

      result = {
        dryRun,
        newStates: insertedStates.length,
        newLgas: insertedLgas.length,
        newWards: insertedWards.length,
        newPollingUnits: created,
        updatedPollingUnits: updated,
        unchangedPollingUnits: unchanged,
      };
      if (dryRun) throw new DryRun();
    });
  } catch (err) {
    if (!(err instanceof DryRun)) throw err;
  }
  if (!result) throw new Error("import produced no result");
  return result;
}
