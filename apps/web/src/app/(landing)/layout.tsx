import Link from "next/link";
import type { ReactNode } from "react";
import { SiteHeader } from "@/components/shell/SiteHeader";
import { getMessages } from "@/messages";
import { playfair } from "../fonts";

/** The front page gets the full width; the other public pages keep their reading column. */
export default function LandingLayout({ children }: { children: ReactNode }) {
  const t = getMessages().site;
  return (
    <div className={`${playfair.variable} flex min-h-dvh flex-col bg-ground`}>
      <SiteHeader width="max-w-[1280px]" />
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
