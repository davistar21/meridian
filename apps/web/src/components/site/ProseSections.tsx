interface Section {
  h: string;
  p: string;
  /** Optional named items under the paragraph, e.g. tools Meridian works with. */
  items?: readonly { name: string; p: string }[];
}

/** Title, lead and plain sections: the about and privacy pages. */
export function ProseSections({
  title,
  lead,
  sections,
}: {
  title: string;
  lead: string;
  sections: readonly Section[];
}) {
  return (
    <article className="flex flex-col gap-8 text-[17px] leading-relaxed">
      <header className="border-b border-line pb-8">
        <h1 className="font-serif text-5xl font-semibold tracking-tight">{title}</h1>
        <p className="mt-3 font-serif text-2xl text-primary-700">{lead}</p>
      </header>
      {sections.map((s) => (
        <section key={s.h}>
          <h2 className="font-serif text-2xl font-semibold">{s.h}</h2>
          <p className="mt-2 text-ink-2">{s.p}</p>
          {s.items && (
            <dl className="mt-4 flex flex-col divide-y divide-line border-y border-line">
              {s.items.map((item) => (
                <div key={item.name} className="grid gap-1 py-3 sm:grid-cols-[12rem_1fr] sm:gap-6">
                  <dt className="font-medium text-ink">{item.name}</dt>
                  <dd className="text-ink-2">{item.p}</dd>
                </div>
              ))}
            </dl>
          )}
        </section>
      ))}
    </article>
  );
}
