import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import type { UserRef } from "@/types";

/** Neutral shape every record type maps to. `reasons` are display labels chosen by the caller. */
export type DuplicateWarningData = {
  matches: {
    id: string;
    name: string;
    /** Extra meta shown before the owner (a domain, a company name). */
    detail: string | null;
    archived: boolean;
    owner: UserRef;
    reasons: string[];
    /** Kind of record ("Lead", "Contact", "Company"), when a form checks several kinds. */
    typeLabel?: string;
    /** Where Open goes; defaults to `hrefFor(id)`. */
    href?: string;
  }[];
  hiddenCount: number;
};

/**
 * Inline panel listing existing records that match what is being typed. Warns only;
 * "create anyway" is the normal submit. Open links use a new tab so the form is kept.
 * A form that checks several kinds of record gives each match a `typeLabel` and `href`, and
 * sets `title` and `hiddenText` to its own wording.
 */
export function DuplicateWarning({
  duplicates,
  hrefFor,
  noun = "company",
  nounPlural = "companies",
  title,
  hiddenText,
}: {
  duplicates: DuplicateWarningData | undefined;
  hrefFor: (id: string) => string;
  noun?: string;
  nounPlural?: string;
  /** Replaces the heading ("Similar records already exist"). */
  title?: string;
  /** Replaces the outside-your-scope sentence; receives the hidden count. */
  hiddenText?: (count: number) => string;
}) {
  const matches = duplicates?.matches ?? [];
  const hidden = duplicates?.hiddenCount ?? 0;
  const visible = matches.length > 0 || hidden > 0;

  return (
    <div role="status" aria-live="polite">
      {visible ? (
        <div className="flex flex-col gap-2 rounded-xl bg-muted/60 p-3 text-sm">
          <p className="font-medium">
            {title ??
              (matches.length + hidden === 1
                ? `A similar ${noun} already exists`
                : `Similar ${nounPlural} already exist`)}
          </p>
          {matches.length > 0 ? (
            <ul className="flex flex-col gap-2">
              {matches.map((m) => (
                <li
                  key={`${m.typeLabel ?? ""}${m.id}`}
                  className="flex flex-wrap items-start justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="truncate font-medium">{m.name}</div>
                    <div className="text-xs text-muted-foreground">
                      {[
                        m.typeLabel,
                        m.detail,
                        `Assigned to: ${m.owner.name}`,
                        m.reasons.join(", "),
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {m.archived ? (
                      <Badge variant="outline">Archived</Badge>
                    ) : null}
                    <Link
                      href={m.href ?? hrefFor(m.id)}
                      target="_blank"
                      rel="noreferrer"
                      className="text-sm font-medium underline underline-offset-4"
                    >
                      Open
                      <span className="sr-only"> {m.name} in a new tab</span>
                    </Link>
                  </div>
                </li>
              ))}
            </ul>
          ) : null}
          {hidden > 0 ? (
            <p className="text-muted-foreground">
              {hiddenText
                ? hiddenText(hidden)
                : `${hidden} more matching ${hidden === 1 ? `${noun} is` : `${nounPlural} are`} assigned to people outside your scope.`}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
