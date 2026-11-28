import { eq } from "drizzle-orm";
import type { Db } from "../db/connect";
import { jobs } from "../db/schema";

/** Job types the Python worker knows. Keep in sync with workers/analysis/.../handlers. */
export type JobType = "echo";

/**
 * Queue work for the Python worker. Pass the transaction (`tx`) when the job
 * must only exist if the surrounding write commits.
 */
export async function enqueue(
  db: Pick<Db, "insert">,
  type: JobType,
  payload: Record<string, unknown>,
  opts: { runAfter?: Date; maxAttempts?: number } = {},
): Promise<string> {
  const [row] = await db
    .insert(jobs)
    .values({
      type,
      payload,
      ...(opts.runAfter ? { runAfter: opts.runAfter } : {}),
      ...(opts.maxAttempts ? { maxAttempts: opts.maxAttempts } : {}),
    })
    .returning({ id: jobs.id });
  if (!row) throw new Error("enqueue failed");
  return row.id;
}

export async function getJob(db: Db, id: string) {
  const [row] = await db.select().from(jobs).where(eq(jobs.id, id));
  return row ?? null;
}
