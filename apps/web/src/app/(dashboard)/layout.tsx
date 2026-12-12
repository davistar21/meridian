import type { Metadata } from "next";
import type { ReactNode } from "react";
import { SignOutButton } from "@/components/auth/SignOutButton";
import { DashboardNav } from "@/components/shell/DashboardNav";
import { Logo } from "@/components/shell/Logo";
import { Badge } from "@/components/ui/badge";
import { requireStaff } from "@/lib/auth/current-staff";
import { getMessages } from "@/messages";
import { playfair } from "../fonts";

export const metadata: Metadata = {
  title: { default: "Meridian situation room", template: "%s · Meridian" },
};

/**
 * The situation room: staff only. The session is checked on the server for
 * every page; each API route checks it again, so this guard is not the only
 * line of defence.
 */
export default async function DashboardLayout({ children }: { children: ReactNode }) {
  const user = await requireStaff();
  const m = getMessages();

  return (
    <div className={`${playfair.variable} flex min-h-dvh flex-col`}>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-10 focus:rounded-lg focus:bg-surface focus:px-3 focus:py-2"
      >
        {m.dashboard.skipToContent}
      </a>
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex min-h-16 w-full max-w-7xl flex-wrap items-center gap-x-8 gap-y-2 px-4 py-2 sm:px-8">
          <div className="flex items-center gap-2.5">
            <Logo />
            <span className="text-[17px] font-bold">Meridian</span>
          </div>
          {/* On phones the nav drops to its own row under the logo and the user. */}
          <div className="order-last w-full md:order-none md:w-auto">
            <DashboardNav role={user.role} />
          </div>
          <div className="ml-auto flex items-center gap-3">
            <div className="flex flex-col items-end leading-tight">
              <span className="hidden text-sm font-medium sm:inline" data-testid="staff-name">
                {user.displayName}
              </span>
              <Badge variant="outline" className="mt-0.5">
                {m.roles[user.role]}
              </Badge>
            </div>
            <SignOutButton />
          </div>
        </div>
      </header>
      <main id="main" className="flex flex-1 flex-col">
        {children}
      </main>
    </div>
  );
}
