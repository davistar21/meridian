"use client";

import { Menu, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { Logo } from "@/components/shell/Logo";
import { getMessages } from "@/messages";

const LINKS = [
  { href: "/ask", key: "ask" },
  { href: "/verify", key: "verify" },
  { href: "/about", key: "about" },
  { href: "/privacy", key: "privacy" },
] as const;

/**
 * The public site header: the logo, and every other link behind one menu
 * button on all screen sizes. Closes on Escape, an outside click, or moving page.
 */
export function SiteHeader({ width = "max-w-3xl" }: { width?: string }) {
  const t = getMessages().site;
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const panelId = useId();
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  // A new page closes the menu.
  const [lastPath, setLastPath] = useState(pathname);
  if (pathname !== lastPath) {
    setLastPath(pathname);
    setOpen(false);
  }

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        button.current?.focus();
      }
    };
    const onClick = (e: MouseEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onClick);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onClick);
    };
  }, [open]);

  return (
    <header className="relative z-20" ref={root}>
      <div
        className={`mx-auto flex w-full ${width} items-center justify-between px-4 py-3 sm:px-8`}
      >
        <Link href="/" className="flex min-h-11 items-center gap-2.5" aria-label="Meridian, home">
          <Logo />
          <span className="text-[17px] font-semibold">Meridian</span>
        </Link>
        <button
          ref={button}
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((v) => !v)}
          className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-[10px] px-3.5 text-[15px] font-medium text-ink ring-1 ring-line ring-inset transition-colors duration-200 hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          {open ? (
            <X className="size-4.5" aria-hidden="true" />
          ) : (
            <Menu className="size-4.5" aria-hidden="true" />
          )}
          {open ? t.menuClose : t.menu}
        </button>
      </div>
      <div
        id={panelId}
        className={`absolute inset-x-0 top-full border-b border-line bg-surface transition-[opacity,transform] duration-200 ease-out motion-reduce:transition-none ${
          open
            ? "translate-y-0 opacity-100"
            : "pointer-events-none invisible -translate-y-2 opacity-0"
        }`}
      >
        <nav
          aria-label="Site"
          className={`mx-auto flex w-full ${width} flex-col px-4 py-3 sm:px-8`}
        >
          {LINKS.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              aria-current={pathname === l.href ? "page" : undefined}
              className="flex min-h-12 items-center rounded-lg px-3 text-[17px] text-ink-2 hover:bg-line-soft hover:text-ink aria-[current=page]:font-medium aria-[current=page]:text-ink"
            >
              {t.nav[l.key]}
            </Link>
          ))}
          <Link
            href="/sign-in"
            className="mt-2 mb-1 flex min-h-12 items-center rounded-lg px-3 text-[17px] font-medium text-primary-700 hover:bg-primary-50"
          >
            {t.nav.staff}
          </Link>
        </nav>
      </div>
    </header>
  );
}
