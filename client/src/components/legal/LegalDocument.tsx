import type { ReactNode } from "react";
import { LegalContactBlock } from "@/components/legal/LegalContactBlock";
import { LegalDraftBanner } from "@/components/legal/LegalDraftBanner";
import type { LegalBlock, LegalText } from "@/lib/legal/legal-document";
import {
  isLegalDraft,
  LEGAL_EFFECTIVE_DATE,
} from "@/lib/legal/legal-status";

const DATE = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "long",
  timeZone: "UTC",
});

function effectiveLine(): string {
  if (isLegalDraft() || !LEGAL_EFFECTIVE_DATE) return "Draft, not yet in effect";
  return `Effective ${DATE.format(new Date(`${LEGAL_EFFECTIVE_DATE}T00:00:00Z`))}`;
}

function Block({ block }: { block: LegalBlock }) {
  if (block.type === "list") {
    return (
      <ul className="list-disc space-y-1.5 ps-6 text-base leading-7">
        {block.items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    );
  }
  return <p className="text-base leading-7">{block.text}</p>;
}

/**
 * Lays out a structured legal text: the page `h1`, a summary, the draft banner while the text is a
 * draft, numbered sections, and the firm's contact block where a section asks for it. `children`
 * go after the sections (the deletion form and the Meta status block). Tokens only, so light, dark
 * and print all read well.
 */
export function LegalDocument({
  text,
  children,
}: {
  text: LegalText;
  children?: ReactNode;
}) {
  const draft = isLegalDraft();
  return (
    <article className="grid gap-8">
      <header className="grid gap-3">
        <h1 className="text-3xl font-semibold tracking-tight">{text.title}</h1>
        <p className="text-base leading-7 text-muted-foreground">{text.summary}</p>
        <p className="text-sm text-muted-foreground">{effectiveLine()}</p>
        <LegalDraftBanner />
      </header>

      {text.sections.map((section, index) => (
        <section
          key={section.id}
          aria-labelledby={`legal-${section.id}`}
          className="grid gap-3"
        >
          <h2
            id={`legal-${section.id}`}
            className="text-xl font-semibold tracking-tight break-after-avoid"
          >
            {index + 1}. {section.heading}
          </h2>
          {section.blocks.map((block, i) => (
            <Block key={i} block={block} />
          ))}
          {draft && section.draftNote ? (
            <p className="rounded-xl bg-muted px-4 py-3 text-sm text-muted-foreground print:bg-transparent">
              <span className="font-medium">Draft note:</span> {section.draftNote}
            </p>
          ) : null}
          {section.contact ? <LegalContactBlock /> : null}
        </section>
      ))}

      {children}
    </article>
  );
}
