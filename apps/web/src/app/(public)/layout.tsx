import Link from "next/link";
import type { ReactNode } from "react";
import { Logo } from "@/components/shell/Logo";
import { getMessages } from "@/messages";
import { playfair } from "../fonts";

/** Public pages: no sign-in, nothing personal, nothing that needs a session. */
export default function PublicLayout({ children }: { children: ReactNode }) {
  const t = getMessages().site;
  return (
    <div className={`${playfair.variable} flex min-h-dvh flex-col`}>
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex w-full max-w-3xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3 sm:px-7">
          <Link href="/about" className="flex items-center gap-2.5">
            <Logo />
            <span className="text-[17px] font-bold">Meridian</span>
          </Link>
          <nav aria-label="Site" className="flex flex-wrap gap-1 text-sm">
            <Link className="rounded-lg px-3 py-2 hover:bg-line-soft" href="/ask">
              {t.nav.ask}
            </Link>
            <Link className="rounded-lg px-3 py-2 hover:bg-line-soft" href="/verify">
              {t.nav.verify}
            </Link>
            <Link className="rounded-lg px-3 py-2 hover:bg-line-soft" href="/about">
              {t.nav.about}
            </Link>
            <Link className="rounded-lg px-3 py-2 hover:bg-line-soft" href="/privacy">
              {t.nav.privacy}
            </Link>
          </nav>
          <Link className="ml-auto text-sm text-primary-700 hover:underline" href="/sign-in">
            {t.nav.staff}
          </Link>
        </div>
      </header>
      <main id="main" className="mx-auto w-full max-w-3xl flex-1 px-4 py-8 sm:px-7">
        {children}
      </main>
      <footer className="border-t border-line px-4 py-6 text-center text-xs text-ink-2">
        {t.footer}
        {/* Only outside production: a real deployment carries no sample-data notices. */}
        {process.env.NODE_ENV !== "production" && <span className="block">{t.footerSample}</span>}
      </footer>
    </div>
  );
}
