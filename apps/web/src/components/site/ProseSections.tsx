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
    <article className="flex max-w-2xl flex-col gap-6">
      <header>
        <h1 className="font-serif text-4xl font-semibold">{title}</h1>
        <p className="mt-2 text-lg text-ink-2">{lead}</p>
      </header>
      {sections.map((s) => (
        <section key={s.h}>
          <h2 className="font-serif text-xl font-semibold">{s.h}</h2>
          <p className="mt-1 leading-relaxed">{s.p}</p>
        </section>
      ))}
    </article>
  );
}
