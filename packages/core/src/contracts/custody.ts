import { z } from "zod";
import { Id, IsoDateTime, PageQuery, page, Sha256Hex } from "../primitives";

export const CustodyAction = z.enum([
  "view_incident_location",
  "view_incident_media",
  "create_user",
  "update_user",
  "pack_built",
  "pack_downloaded",
  "pack_certified",
  "unseal",
]);
export type CustodyAction = z.infer<typeof CustodyAction>;

/** One custody-log row. IDs and flags only; never locations or anything about an observer. */
export const AccessLogEntry = z.object({
  seq: z.number().int().positive(),
  at: IsoDateTime,
  actor: z.object({ id: Id, displayName: z.string() }).nullable(),
  action: CustodyAction,
  subject: z.record(z.string(), z.union([z.string(), z.boolean()])),
  hash: Sha256Hex,
});
export type AccessLogEntry = z.infer<typeof AccessLogEntry>;

/** GET /api/access-log   (roles: admin, legal) - newest first. */
export const ListAccessLogQuery = PageQuery.extend({
  action: CustodyAction.optional(),
  actorUserId: Id.optional(),
});
export type ListAccessLogQuery = z.infer<typeof ListAccessLogQuery>;

export const ListAccessLogResponse = page(AccessLogEntry).extend({
  /** The whole chain re-checked on this read: every link and every hash. */
  chain: z.discriminatedUnion("ok", [
    z.object({ ok: z.literal(true), entries: z.number().int().nonnegative(), head: Sha256Hex }),
    z.object({
      ok: z.literal(false),
      failedSeq: z.number().int().positive(),
      reason: z.enum(["broken_link", "hash_mismatch"]),
    }),
  ]),
});
export type ListAccessLogResponse = z.infer<typeof ListAccessLogResponse>;
