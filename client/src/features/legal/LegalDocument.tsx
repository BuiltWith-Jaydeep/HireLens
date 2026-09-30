// Renders a legal page (Terms, Privacy) from structured content: title,
// last-updated date, a contents list and numbered sections. The pages hold
// only the text; this component owns the layout (glass design, readable
// measure, anchor links).

import type { ReactNode } from "react";
import { Card } from "../../components/ui";

export interface LegalSection {
  id: string;
  title: string;
  body: ReactNode;
}

export function LegalDocument({
  title,
  updated,
  intro,
  sections,
}: {
  title: string;
  updated: string;
  intro: ReactNode;
  sections: LegalSection[];
}) {
  return (
    <article className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl font-bold text-[var(--ink)]">{title}</h1>
        <p className="text-sm text-[var(--ink-muted)]">Last updated: {updated}</p>
        <div className="text-[15px] leading-relaxed text-[var(--ink-2)]">{intro}</div>
      </header>

      <Card variant="subtle">
        <nav aria-label="Contents">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-[var(--ink-muted)]">Contents</p>
          <ol className="grid gap-1 text-sm sm:grid-cols-2">
            {sections.map((s, i) => (
              <li key={s.id}>
                <a href={`#${s.id}`} onClick={(e) => jump(e, s.id)} className="text-[var(--ink-2)] hover:text-[var(--role)]">
                  {i + 1}. {s.title}
                </a>
              </li>
            ))}
          </ol>
        </nav>
      </Card>

      {sections.map((s, i) => (
        <section key={s.id} id={s.id} className="scroll-mt-24">
          <h2 className="mb-2 text-lg font-semibold text-[var(--ink)]">
            {i + 1}. {s.title}
          </h2>
          <div className="flex flex-col gap-2 text-[15px] leading-relaxed text-[var(--ink-2)] [&_li]:ml-5 [&_li]:list-disc [&_strong]:text-[var(--ink)]">
            {s.body}
          </div>
        </section>
      ))}
    </article>
  );
}

/** In-page jump without touching the HashRouter's URL. */
function jump(e: React.MouseEvent, id: string) {
  e.preventDefault();
  document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
}
