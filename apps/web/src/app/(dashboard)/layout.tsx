import type { Metadata } from "next";
import type { ReactNode } from "react";
import { DashboardNav } from "@/components/shell/DashboardNav";
import { Logo } from "@/components/shell/Logo";
import { playfair } from "../fonts";

export const metadata: Metadata = {
  title: { default: "Meridian situation room", template: "%s · Meridian" },
};

/** The situation room: desktop-first, role-aware (role badge arrives in stage 2). */
export default function DashboardLayout({ children }: { children: ReactNode }) {
  return (
    <div className={`${playfair.variable} flex min-h-dvh flex-col`}>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-10 focus:rounded-lg focus:bg-surface focus:px-3 focus:py-2"
      >
        Skip to content
      </a>
      <header className="flex min-h-16 flex-wrap items-center gap-x-7 gap-y-2 border-b border-line bg-surface px-7 py-2">
        <div className="flex items-center gap-2.5">
          <Logo />
          <span className="text-[17px] font-bold">Meridian</span>
        </div>
        <DashboardNav />
      </header>
      <main id="main" className="flex flex-1 flex-col">
        {children}
      </main>
    </div>
  );
}
