import "server-only";
import type { Db } from "../db/client";
import { reportRejections } from "../db/schema";

/** Keep only the reason, a short detail and the pseudonym hash (decided 6 Dec 2026). Returns the record's ID. */
export async function recordRejection(
  db: Db,
  reason: string,
  pseudonymHash: string | null,
  detail?: string,
): Promise<string> {
  const [row] = await db
    .insert(reportRejections)
    .values({ reason, pseudonymHash, detail: detail ?? null })
    .returning({ id: reportRejections.id });
  if (!row) throw new Error("rejection insert failed");
  return row.id;
}
