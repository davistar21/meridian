"use client";

import type { Role } from "@meridian/core";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";

/** Where each role starts and what they do there. Development only. */
const ROLES: Record<Role, { lands: string; does: string }> = {
  vetted_analyst: { lands: "/dashboard", does: "Reviews incidents, sees exact locations" },
  accreditation_officer: {
    lands: "/dashboard/observers",
    does: "Registers observers, issues enrolment QR codes",
  },
  legal: { lands: "/dashboard", does: "Reviews incidents, builds evidence packs" },
  volunteer: { lands: "/dashboard", does: "Watches the queue, ward-level locations only" },
  admin: { lands: "/dashboard", does: "Manages staff accounts" },
};

/**
 * One-click sign-in as any seeded demo user, through GET /api/dev/login.
 * Rendered only when AUTH_DEV_LOGIN is on, which production refuses to start with.
 */
export function DevSignIn({ users }: { users: { id: string; displayName: string; role: Role }[] }) {
  const [pending, setPending] = useState<string | null>(null);

  async function signInAs(id: string, role: Role) {
    setPending(id);
    await fetch(`/api/dev/login?userId=${encodeURIComponent(id)}`, { credentials: "same-origin" });
    window.location.assign(ROLES[role].lands);
  }

  const ordered = [...users].sort(
    (a, b) => Object.keys(ROLES).indexOf(a.role) - Object.keys(ROLES).indexOf(b.role),
  );

  return (
    <section
      aria-labelledby="dev-signin"
      className="flex flex-col gap-3 rounded-xl border-[1.5px] border-dashed border-mock bg-mock-soft p-4"
    >
      <div>
        <h2 id="dev-signin" className="text-sm font-semibold text-mock">
          Development: sign in as
        </h2>
        <p className="text-xs text-ink-2">No password or code needed on this machine.</p>
      </div>
      <ul className="flex flex-col gap-2">
        {ordered.map((u) => (
          <li key={u.id}>
            <Button
              variant="outline"
              className="h-auto w-full flex-col items-start gap-0.5 bg-surface py-2 text-left"
              disabled={pending !== null}
              onClick={() => void signInAs(u.id, u.role)}
            >
              <span className="flex items-center gap-2 font-semibold">
                {pending === u.id && <Spinner />}
                {u.displayName}
              </span>
              <span className="text-xs font-normal text-ink-2">{ROLES[u.role].does}</span>
            </Button>
          </li>
        ))}
      </ul>
      <a href="/capture" className="text-sm font-semibold text-primary-700 underline">
        Open the observer phone app instead →
      </a>
    </section>
  );
}
