import "server-only";
import type { Role } from "@meridian/core";

/** No emails, names or credentials: the custody log is about access, not PII. */
export interface StaffChangeEvent {
  actorUserId: string;
  targetUserId: string;
  action: "create_user" | "update_user";
  before?: { role: Role; disabled: boolean };
  after: { role: Role; disabled: boolean };
}

/**
 * CUSTODY SEAM. Every user-admin change goes through here so the call sites
 * are already correct when Noah exposes recordAccess() from server/custody
 * (docs/noah.md, due 3 Dec). Until then this is deliberately a no-op rather
 * than writing an ad-hoc log: the real custody log is append-only and
 * hash-linked, and a second silent audit trail would be worse than none.
 *
 * TODO(custody): replace the body with recordAccess({ ... }) and remove this
 * note. Tracked in docs/demilade.md.
 */
export async function recordStaffChange(event: StaffChangeEvent): Promise<void> {
  void event;
}
