/** Title, lead and plain sections: the about and privacy pages. */
export function ProseSections({
  title,
  lead,
  sections,
}: {
  title: string;
  lead: string;
  sections: readonly { h: string; p: string }[];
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
        </section>
      ))}
    </article>
  );
}
