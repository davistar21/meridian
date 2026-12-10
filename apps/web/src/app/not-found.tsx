import Link from "next/link";
import { Logo } from "@/components/shell/Logo";
import { getMessages } from "@/messages";
import { playfair } from "./fonts";

/** Any unknown address. Public, so it shows nothing that needs a session. */
export default function NotFound() {
  const t = getMessages().notFound;
  return (
    <main
      id="main"
      className={`${playfair.variable} mx-auto flex min-h-dvh w-full max-w-xl flex-col items-start justify-center gap-6 px-6 py-16`}
    >
      <Link href="/about" className="flex items-center gap-2.5">
        <Logo size={32} />
        <span className="text-lg font-bold">Meridian</span>
      </Link>
      <p className="font-serif text-7xl font-semibold text-primary-700">404</p>
      <div className="flex flex-col gap-2">
        <h1 className="font-serif text-3xl font-semibold tracking-tight">{t.title}</h1>
        <p className="text-base text-ink-2">{t.body}</p>
      </div>
      <div className="flex flex-wrap gap-3">
        <Link
          href="/verify"
          className="rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground hover:bg-primary-700"
        >
          {t.home}
        </Link>
        <Link
          href="/sign-in"
          className="rounded-lg border border-line bg-surface px-4 py-2.5 text-sm font-semibold hover:bg-line-soft"
        >
          {t.staff}
        </Link>
      </div>
    </main>
  );
}
