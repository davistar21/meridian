import type { Metadata } from "next";
import type { ReactNode } from "react";
import { SignOutButton } from "@/components/auth/SignOutButton";
import { DashboardNav } from "@/components/shell/DashboardNav";
import { Logo } from "@/components/shell/Logo";
import { requireStaff } from "@/lib/auth/current-staff";
import { getMessages } from "@/messages";
import { playfair } from "../fonts";

export const metadata: Metadata = {
  title: { default: "Meridian situation room", template: "%s · Meridian" },
};

/** Two letters for the account mark: first and last name initials. */
function initials(name: string) {
  const parts = name.trim().split(/\s+/);
  return (
    (parts[0]?.[0] ?? "") + (parts.length > 1 ? (parts.at(-1)?.[0] ?? "") : "")
  ).toUpperCase();
}

/**
 * The situation room: staff only. The session is checked on the server for
 * every page; each API route checks it again, so this guard is not the only
 * line of defence.
 *
 * Desktop: a fixed sidebar with the nav and the signed-in account. Phones: a
 * slim header with the account, and the nav as a row of tabs under it.
 */
export default async function DashboardLayout({ children }: { children: ReactNode }) {
  const user = await requireStaff();
  const m = getMessages();
  const role = m.roles[user.role];

  return (
    <div className={`${playfair.variable} min-h-dvh lg:grid lg:grid-cols-[15rem_minmax(0,1fr)]`}>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-surface focus:px-3 focus:py-2"
      >
        {m.dashboard.skipToContent}
      </a>

      <aside className="sticky top-0 hidden h-dvh flex-col border-r border-line bg-surface lg:flex">
        <div className="flex h-16 items-center gap-2.5 px-5">
          <Logo />
          <span className="text-[17px] font-bold tracking-tight">Meridian</span>
        </div>
        <div className="flex-1 overflow-y-auto px-3 py-2">
          <DashboardNav role={user.role} variant="sidebar" />
        </div>
        <div className="flex flex-col gap-2 border-t border-line p-3">
          <div className="flex items-center gap-3 px-2 py-1">
            <span
              aria-hidden
              className="grid size-9 shrink-0 place-items-center rounded-full bg-line-soft text-sm font-semibold text-ink-2"
            >
              {initials(user.displayName)}
            </span>
            <div className="flex min-w-0 flex-col leading-tight">
              <span className="truncate text-sm font-medium" data-testid="staff-name">
                {user.displayName}
              </span>
              <span className="truncate text-xs text-ink-2">{role}</span>
            </div>
          </div>
          <SignOutButton className="w-full justify-start" />
        </div>
      </aside>

      <div className="flex min-w-0 flex-col">
        <header className="sticky top-0 z-30 border-b border-line bg-surface/95 backdrop-blur lg:hidden">
          <div className="flex h-14 items-center gap-2.5 px-4">
            <Logo size={24} />
            <span className="font-bold tracking-tight">Meridian</span>
            <div className="ml-auto flex min-w-0 items-center gap-1">
              <span className="truncate text-xs text-ink-2">{role}</span>
              <SignOutButton />
            </div>
          </div>
          <DashboardNav role={user.role} variant="bar" />
        </header>
        <main id="main" className="flex flex-1 flex-col">
          {children}
        </main>
      </div>
    </div>
  );
}
