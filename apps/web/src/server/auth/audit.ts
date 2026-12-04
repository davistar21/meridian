import "server-only";
import type { Role } from "@meridian/core";
import { recordAccess, type CustodySubject } from "../custody/service";
import { getDb } from "../db/client";

/** No emails, names or credentials: the custody log is about access, not PII. */
export interface StaffChangeEvent {
  actorUserId: string;
  targetUserId: string;
  action: "create_user" | "update_user";
  before?: { role: Role; disabled: boolean };
  after: { role: Role; disabled: boolean };
}

/** Every user-admin change is written to the append-only custody log. */
export async function recordStaffChange(event: StaffChangeEvent): Promise<void> {
  const subject: CustodySubject = {
    targetUserId: event.targetUserId,
    afterRole: event.after.role,
    afterDisabled: event.after.disabled,
  };
  if (event.before) {
    subject.beforeRole = event.before.role;
    subject.beforeDisabled = event.before.disabled;
  }
  await recordAccess(getDb(), { actorUserId: event.actorUserId, action: event.action, subject });
}
