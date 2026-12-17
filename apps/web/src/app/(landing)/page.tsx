import Image from "next/image";
import Link from "next/link";
import { getMessages } from "@/messages";
import "./landing.css";

export const metadata = {
  title: "Meridian: evidence a court can check",
  description:
    "Accredited observers film what happens at polling units. Each recording is signed on the phone, reviewed in a situation room and packed into a file anyone can check.",
};

const DESKTOP = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };
const isPhone = (src: string) => /record|sent|notes|calculator/.test(src);

const primaryBtn =
  "inline-flex min-h-12 items-center rounded-[10px] bg-primary px-5 text-base font-medium text-white transition-colors duration-200 hover:bg-primary-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary";
const quietBtn =
  "inline-flex min-h-12 items-center rounded-[10px] px-5 text-base font-medium text-ink ring-1 ring-line ring-inset transition-colors duration-200 hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary";
const wrap = "mx-auto w-full max-w-[1280px] px-4 sm:px-8";
const h2 =
  "text-[clamp(2rem,4vw,3rem)] leading-[1.05] font-semibold tracking-[-0.03em] text-balance";

function Shot({
  src,
  alt,
  className,
  priority,
}: {
  src: string;
  alt: string;
  className?: string;
  priority?: boolean;
}) {
  const size = isPhone(src) ? PHONE : DESKTOP;
  return (
    <Image
      src={src}
      alt={alt}
      {...size}
      className={className}
      priority={priority ?? false}
      sizes="(min-width: 1024px) 640px, 100vw"
    />
  );
}

/** The public front page: one recording's journey from a polling unit to a court. */
export default function LandingPage() {
  const t = getMessages().landing;
  return (
    <div className="text-ink">
      {/* Hero */}
      <section className="overflow-hidden">
        <div
          className={`${wrap} grid items-start gap-12 pt-10 pb-20 lg:grid-cols-[minmax(0,640px)_1fr] lg:pt-20 lg:pb-28`}
        >
          <div className="flex flex-col gap-7">
            <h1 className="text-[clamp(3rem,7vw,5.25rem)] leading-[0.98] font-semibold tracking-[-0.045em]">
              {t.title}{" "}
              <span className="lp-mark">
                {t.titleMark}
                <span className="lp-rule" aria-hidden="true" />
                <span
                  className={`lp-hash font-mono text-[13px] font-normal tracking-normal text-ink-3`}
                  aria-hidden="true"
                >
                  sha256 9f2c…e41a
                </span>
              </span>
            </h1>
            <p className="mt-5 max-w-[34em] text-lg leading-relaxed text-pretty text-ink-2 sm:text-xl">
              {t.lead}
            </p>
            <div className="flex flex-wrap gap-3">
              <Link href="/verify" className={primaryBtn}>
                {t.primary}
              </Link>
              <Link href="/ask" className={quietBtn}>
                {t.secondary}
              </Link>
            </div>
          </div>

          <div className={`lp-stage relative min-h-[300px] sm:min-h-[460px] lg:min-h-[600px]`}>
            <div className={`lp-desk absolute top-0 left-6 w-[min(880px,140%)] sm:left-16`}>
              <Shot
                priority
                src="/landing/queue.png"
                alt="The situation room's incident queue."
                className="h-auto w-full rounded-xl bg-surface ring-1 ring-line"
              />
            </div>
            <div
              className={`lp-phone absolute top-[38%] left-0 w-[30%] max-w-[220px] min-w-[120px]`}
            >
              <Shot
                priority
                src="/landing/record.png"
                alt="The observer app recording at a polling unit."
                className="h-auto w-full rounded-[24px] bg-night ring-[5px] ring-night"
              />
            </div>
          </div>
        </div>
      </section>

      {/* The problem */}
      <section className="bg-surface">
        <div
          className={`${wrap} grid gap-6 py-20 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-16 lg:py-28`}
        >
          <h2 className={h2}>
            {t.problemTitle} <span className="font-serif font-medium italic">{t.problemMark}</span>
          </h2>
          <p className="self-end text-lg leading-relaxed text-pretty text-ink-2">{t.problem}</p>
        </div>
      </section>

      {/* One recording, start to finish */}
      <section className="lp-chain" aria-labelledby="chain">
        <div className={`${wrap} pt-24 lg:pt-32`}>
          <h2 id="chain" className={`${h2} max-w-[18ch]`}>
            {t.chainTitle}
          </h2>
          <p className="mt-4 max-w-[40em] text-lg text-ink-2">{t.chainLead}</p>
        </div>
        <div
          className={`${wrap} grid gap-10 pb-24 lg:grid-cols-[minmax(0,400px)_1fr] lg:gap-16 lg:pb-32`}
        >
          <ol className="flex flex-col">
            {t.chain.map((step, i) => (
              <li
                key={step.h}
                className={`lp-step flex flex-col justify-center gap-3 py-10 lg:min-h-[72vh]`}
              >
                <h3 className="flex items-baseline gap-3 text-2xl font-semibold tracking-[-0.015em]">
                  <span className="text-base text-ink-3 tabular-nums">{i + 1}</span>
                  {step.h}
                </h3>
                <p className="text-[17px] leading-relaxed text-ink-2">{step.p}</p>
                <Shot
                  src={step.img}
                  alt={step.alt}
                  className={`mt-4 h-auto rounded-xl ring-1 ring-line lg:hidden ${isPhone(step.img) ? "w-1/2 max-w-[220px]" : "w-full"}`}
                />
              </li>
            ))}
          </ol>
          <div className="hidden lg:block" aria-hidden="true">
            <div className={`lp-stage sticky top-[14vh] flex h-[72vh] items-center justify-center`}>
              <div
                className={`lp-layers aspect-[16/10] w-[min(600px,90%)] translate-x-16 translate-y-16`}
              >
                {t.chain.map((step, i) => (
                  <div
                    key={step.h}
                    className={`lp-layer flex flex-col overflow-hidden rounded-xl bg-surface ${
                      i === t.chain.length - 1 ? "ring-2 ring-primary" : "ring-1 ring-line"
                    }`}
                  >
                    <div className="flex items-center gap-2 px-4 py-2.5 text-sm font-medium">
                      <span className="text-ink-3 tabular-nums">{i + 1}</span>
                      {step.h}
                    </div>
                    <div className="flex min-h-0 flex-1 items-start justify-center bg-line-soft">
                      <Shot
                        src={step.img}
                        alt=""
                        className="h-full w-auto object-contain object-top"
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Safety */}
      <section className="bg-night text-night-text" aria-labelledby="safety">
        <div
          className={`${wrap} grid gap-14 py-24 lg:grid-cols-[minmax(0,1fr)_minmax(0,460px)] lg:py-32`}
        >
          <div className="flex flex-col gap-6">
            <h2 id="safety" className={h2}>
              {t.safetyTitle}
            </h2>
            <p className="max-w-[36em] text-lg text-pretty text-[#c3cad6]">{t.safetyLead}</p>
            <ul className="mt-2 flex max-w-[40em] flex-col gap-5 text-[17px] leading-relaxed">
              {t.safety.map((line) => (
                <li key={line} className="text-pretty">
                  {line}
                </li>
              ))}
            </ul>
            <Link
              href="/privacy"
              className="mt-2 w-fit text-[17px] text-white underline underline-offset-4 hover:text-saffron-300"
            >
              {t.safetyMore}
            </Link>
          </div>
          <div className={`lp-stage flex items-center justify-center gap-6`}>
            <Shot
              src={t.safetyImgs[0].img}
              alt={t.safetyImgs[0].alt}
              className="h-auto w-[44%] max-w-[210px] rounded-[24px] ring-[5px] ring-night-line"
            />
            <div className={`lp-turn w-[44%] max-w-[210px]`}>
              <Shot
                src={t.safetyImgs[1].img}
                alt={t.safetyImgs[1].alt}
                className="h-auto w-full rounded-[24px] ring-[5px] ring-night-line"
              />
            </div>
          </div>
        </div>
      </section>

      {/* AI */}
      <section aria-labelledby="ai">
        <div className={`${wrap} py-24 lg:py-32`}>
          <h2 id="ai" className={`${h2} max-w-[20ch]`}>
            {t.aiTitle}
          </h2>
          <p className="mt-4 max-w-[40em] text-lg text-ink-2">{t.aiLead}</p>
          <div className="mt-12 grid gap-5 lg:grid-cols-6">
            {t.ai.map((card, i) => (
              <article
                key={card.h}
                className={`lp-rise flex flex-col gap-4 rounded-[20px] bg-surface p-7 ${
                  i === 0
                    ? "lg:col-span-4 lg:row-span-2"
                    : i === 3
                      ? "lg:col-span-6"
                      : "lg:col-span-2"
                }`}
              >
                <h3 className="text-xl font-semibold tracking-[-0.01em]">{card.h}</h3>
                <p className="text-[17px] leading-relaxed text-pretty text-ink-2">{card.p}</p>
                <dl className="grid gap-x-5 gap-y-2 text-[15px] sm:grid-cols-[8rem_1fr]">
                  <dt className="text-ink-3">{t.neverLabel}</dt>
                  <dd>{card.never}</dd>
                  <dt className="text-ink-3">{t.decidesLabel}</dt>
                  <dd>{card.decides}</dd>
                </dl>
                {"img" in card && card.img && (
                  <Shot
                    src={card.img}
                    alt={card.alt ?? ""}
                    className="mt-auto h-auto w-full rounded-xl ring-1 ring-line"
                  />
                )}
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* Try it */}
      <section className="bg-surface" aria-labelledby="try">
        <div className={`${wrap} py-24 lg:py-28`}>
          <h2 id="try" className={h2}>
            {t.tryTitle}
          </h2>
          <div className="mt-10 grid gap-10 md:grid-cols-2 md:gap-16">
            {t.try.map((item, i) => (
              <div key={item.h} className="flex flex-col items-start gap-3">
                <h3 className="text-2xl font-semibold tracking-[-0.015em]">{item.h}</h3>
                <p className="max-w-[34em] text-[17px] leading-relaxed text-ink-2">{item.p}</p>
                <Link href={item.href} className={`mt-2 ${i === 0 ? primaryBtn : quietBtn}`}>
                  {item.action}
                </Link>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Honest note */}
      <section aria-labelledby="honest">
        <div className={`${wrap} grid gap-6 py-20 lg:grid-cols-[minmax(0,320px)_1fr] lg:gap-16`}>
          <h2 id="honest" className="text-2xl font-semibold tracking-[-0.015em]">
            {t.honestTitle}
          </h2>
          <div className="flex max-w-[44em] flex-col gap-3 text-[17px] leading-relaxed text-ink-2">
            <p>{t.real}</p>
            <p>{t.simulated}</p>
            <p>{t.limits}</p>
            <Link
              href="/about"
              className="w-fit text-primary-700 underline underline-offset-4 hover:text-primary"
            >
              {t.more}
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
