import Link from "next/link";
import type { ReactNode } from "react";
import { Logo } from "@/components/shell/Logo";
import { getMessages } from "@/messages";
import { playfair } from "../fonts";

/** The front page gets the full width; the other public pages keep their reading column. */
export default function LandingLayout({ children }: { children: ReactNode }) {
  const t = getMessages().site;
  return (
    <div className={`${playfair.variable} flex min-h-dvh flex-col bg-ground`}>
      <header className="mx-auto flex w-full max-w-[1280px] flex-wrap items-center gap-x-8 gap-y-2 px-4 py-4 sm:px-8">
        <Link href="/" className="flex items-center gap-2.5" aria-current="page">
          <Logo />
          <span className="text-[17px] font-semibold">Meridian</span>
        </Link>
        <nav aria-label="Site" className="hidden flex-wrap gap-1 text-[15px] text-ink-2 md:flex">
          <Link className="rounded-lg px-3 py-2.5 hover:bg-line-soft hover:text-ink" href="/ask">
            {t.nav.ask}
          </Link>
          <Link className="rounded-lg px-3 py-2.5 hover:bg-line-soft hover:text-ink" href="/verify">
            {t.nav.verify}
          </Link>
          <Link className="rounded-lg px-3 py-2.5 hover:bg-line-soft hover:text-ink" href="/about">
            {t.nav.about}
          </Link>
          <Link
            className="rounded-lg px-3 py-2.5 hover:bg-line-soft hover:text-ink"
            href="/privacy"
          >
            {t.nav.privacy}
          </Link>
        </nav>
        <Link
          className="ml-auto rounded-lg px-4 py-2.5 text-[15px] font-medium text-ink ring-1 ring-line ring-inset hover:bg-surface"
          href="/sign-in"
        >
          {t.nav.staff}
        </Link>
      </header>
      <main id="main" className="flex-1">
        {children}
      </main>
      <footer className="mx-auto flex w-full max-w-[1280px] flex-col gap-4 px-4 py-10 text-sm text-ink-2 sm:px-8">
        <nav aria-label="Footer" className="flex flex-wrap gap-x-6 gap-y-2 text-[15px]">
          <Link className="py-2 hover:text-ink" href="/ask">
            {t.nav.ask}
          </Link>
          <Link className="py-2 hover:text-ink" href="/verify">
            {t.nav.verify}
          </Link>
          <Link className="py-2 hover:text-ink" href="/about">
            {t.nav.about}
          </Link>
          <Link className="py-2 hover:text-ink" href="/privacy">
            {t.nav.privacy}
          </Link>
        </nav>
        <p>{t.footer}</p>
        {process.env.NODE_ENV !== "production" && <span className="block">{t.footerSample}</span>}
      </footer>
    </div>
  );
}
