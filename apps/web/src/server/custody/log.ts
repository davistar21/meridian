import "server-only";
import type { ListAccessLogQuery, ListAccessLogResponse } from "@meridian/core";
import { ListAccessLogResponse as Schema } from "@meridian/core";
import { and, desc, eq, lt } from "drizzle-orm";
import type { Db } from "../db/client";
import { custodyLog, users } from "../db/schema";
import { ApiError } from "../http/errors";
import { verifyCustodyLog } from "./service";

/** The access log page: newest first, filtered, with the whole chain re-verified. */
export async function listAccessLog(
  db: Db,
  query: ListAccessLogQuery,
): Promise<ListAccessLogResponse> {
  let before: number | undefined;
  if (query.cursor) {
    if (!/^\d+$/.test(query.cursor)) throw new ApiError("bad_request", "Invalid cursor");
    before = Number(query.cursor);
  }
  const rows = await db
    .select({
      seq: custodyLog.seq,
      at: custodyLog.at,
      actorUserId: custodyLog.actorUserId,
      actorName: users.displayName,
      action: custodyLog.action,
      subject: custodyLog.subject,
      hash: custodyLog.hash,
    })
    .from(custodyLog)
    .leftJoin(users, eq(users.id, custodyLog.actorUserId))
    .where(
      and(
        before !== undefined ? lt(custodyLog.seq, before) : undefined,
        query.action ? eq(custodyLog.action, query.action) : undefined,
        query.actorUserId ? eq(custodyLog.actorUserId, query.actorUserId) : undefined,
      ),
    )
    .orderBy(desc(custodyLog.seq))
    .limit(query.limit + 1);

  const page = rows.slice(0, query.limit);
  const last = page.at(-1);
  return Schema.parse({
    items: page.map((r) => ({
      seq: r.seq,
      at: r.at.toISOString(),
      actor: r.actorUserId ? { id: r.actorUserId, displayName: r.actorName ?? "Unknown" } : null,
      action: r.action,
      subject: r.subject,
      hash: r.hash,
    })),
    nextCursor: rows.length > query.limit && last ? String(last.seq) : null,
    chain: await verifyCustodyLog(db),
  });
}
