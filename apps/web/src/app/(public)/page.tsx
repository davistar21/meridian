import Image from "next/image";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { getMessages } from "@/messages";

export const metadata = {
  title: "Meridian: evidence of what happened at the polls",
  description:
    "Accredited observers record sealed evidence on their phones; a situation room reviews it and legal staff hand courts a file anyone can check.",
};

/** The public front page. Staff go on to sign in; observers get the app from an accreditation officer. */
export default function LandingPage() {
  const t = getMessages().landing;
  return (
    <article className="flex flex-col gap-16 text-[17px] leading-relaxed">
      <header className="flex flex-col gap-5 border-b border-line pb-12">
        <h1 className="font-serif text-4xl leading-tight font-semibold tracking-tight sm:text-5xl">
          {t.title}
        </h1>
        <p className="max-w-2xl text-ink-2">{t.lead}</p>
        <div className="flex flex-wrap gap-3">
          <Button asChild size="lg" className="h-11 px-5 text-base">
            <Link href="/sign-in">{t.staff}</Link>
          </Button>
          <Button asChild size="lg" variant="outline" className="h-11 px-5 text-base">
            <Link href="/verify">{t.verify}</Link>
          </Button>
        </div>
      </header>

      <section aria-labelledby="steps" className="flex flex-col gap-10">
        <h2 id="steps" className="font-serif text-3xl font-semibold">
          {t.stepsTitle}
        </h2>
        <ol className="flex flex-col gap-12">
          {t.steps.map((step, i) => (
            <li key={step.h} className="grid items-center gap-6 sm:grid-cols-2 sm:gap-10">
              <div className={i % 2 === 1 ? "sm:order-2" : undefined}>
                <h3 className="flex items-baseline gap-3 font-serif text-2xl font-semibold">
                  <span className="font-sans text-base font-semibold text-saffron-700 tabular-nums">
                    {i + 1}
                  </span>
                  {step.h}
                </h3>
                <p className="mt-2 text-ink-2">{step.p}</p>
              </div>
              <Image
                src={step.img}
                alt={step.alt}
                width={1200}
                height={900}
                sizes="(min-width: 640px) 360px, 100vw"
                className="h-auto w-full rounded-xl border border-line bg-surface"
              />
            </li>
          ))}
        </ol>
      </section>

      <section
        aria-labelledby="voters"
        className="flex flex-col items-start gap-3 rounded-xl border border-line bg-surface p-6"
      >
        <h2 id="voters" className="font-serif text-2xl font-semibold">
          {t.votersTitle}
        </h2>
        <p className="text-ink-2">{t.votersBody}</p>
        <Button asChild variant="outline">
          <Link href="/ask">{t.votersAction}</Link>
        </Button>
      </section>

      <section aria-labelledby="roles">
        <h2 id="roles" className="font-serif text-3xl font-semibold">
          {t.rolesTitle}
        </h2>
        <dl className="mt-5 flex flex-col divide-y divide-line border-y border-line">
          {t.roles.map((role) => (
            <div key={role.name} className="grid gap-1 py-3 sm:grid-cols-[13rem_1fr] sm:gap-6">
              <dt className="font-medium text-ink">{role.name}</dt>
              <dd className="text-ink-2">{role.p}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section aria-labelledby="safety">
        <h2 id="safety" className="font-serif text-3xl font-semibold">
          {t.safetyTitle}
        </h2>
        <ul className="mt-5 flex list-disc flex-col gap-3 pl-5 text-ink-2 marker:text-primary">
          {t.safety.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
        <Link href="/privacy" className="mt-4 inline-block text-primary-700 hover:underline">
          {t.safetyMore}
        </Link>
      </section>

      <section aria-labelledby="works" className="flex flex-col gap-2 border-t border-line pt-10">
        <h2 id="works" className="font-serif text-2xl font-semibold">
          {t.worksTitle}
        </h2>
        <p className="text-ink-2">{t.works}</p>
        <p className="text-ink-2">{t.limits}</p>
        <Link href="/about" className="text-primary-700 hover:underline">
          {t.worksMore}
        </Link>
      </section>
    </article>
  );
}
