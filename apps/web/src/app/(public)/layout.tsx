import type { ReactNode } from "react";
import { SiteHeader } from "@/components/shell/SiteHeader";
import { getMessages } from "@/messages";
import { playfair } from "../fonts";

/** Public pages: no sign-in, nothing personal, nothing that needs a session. */
export default function PublicLayout({ children }: { children: ReactNode }) {
  const t = getMessages().site;
  return (
    <div className={`${playfair.variable} flex min-h-dvh flex-col`}>
      <div className="border-b border-line bg-surface">
        <SiteHeader width="max-w-3xl" />
      </div>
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
