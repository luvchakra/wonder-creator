import { NOTICE_VERSION } from "@wonder/creator-identity/privacy-options";
import { ChevronDown } from "lucide-react";
import type { ReactNode } from "react";
import { noticeDate } from "@/lib/legal";

export type LegalSection = { id: string; title: string; body: ReactNode };

/** A long legal text: when it was updated, a short introduction, what changed, contents, then numbered sections with links to each. */
export function LegalDocument({ title, intro, changed, sections }: { title: string; intro: ReactNode; changed: ReactNode; sections: LegalSection[] }) {
  return (
    <article>
      <h1>{title}</h1>
      <p className="text-[13px] text-ink-muted">Last updated {noticeDate(NOTICE_VERSION)}</p>
      <p>{intro}</p>
      <p>
        <strong>What changed.</strong> {changed}
      </p>
      <details className="group mt-5 border-y border-[#e6dccb]">
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between font-medium [&::-webkit-details-marker]:hidden">
          Contents
          <ChevronDown aria-hidden className="size-4 text-ink-muted group-open:rotate-180" />
        </summary>
        <nav aria-label="Contents" className="pb-3">
          <ol className="grid gap-x-6 sm:grid-cols-2">
            {sections.map((s, i) => (
              <li key={s.id}>
                <a href={`#${s.id}`} className="inline-flex min-h-11 items-center text-[14px] text-ink-muted hover:text-ink hover:underline">
                  {i + 1}. {s.title}
                </a>
              </li>
            ))}
          </ol>
        </nav>
      </details>
      {sections.map((s, i) => (
        <section key={s.id} id={s.id} className="scroll-mt-4">
          <h2>
            {i + 1}. {s.title}
          </h2>
          {s.body}
        </section>
      ))}
    </article>
  );
}
