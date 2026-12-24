import { HugeiconsIcon } from "@hugeicons/react";
import { AccountStatusBadge } from "@/components/accounts/AccountStatusBadge";
import { LeadStatusBadge } from "@/components/leads/LeadStatusBadge";
import { StageBadge } from "@/components/pipelines/StageBadge";
import { ProformaStatusBadge } from "@/components/proformas/ProformaStatusBadge";
import { DocumentStatusBadge } from "@/components/quotations/DocumentStatusBadge";
import { SEARCH_KIND_ICON } from "@/lib/search";
import type { SearchHit } from "@/types";

function HitBadge({ hit }: { hit: SearchHit }) {
  switch (hit.kind) {
    case "LEAD":
      return <LeadStatusBadge status={hit.status} />;
    case "ACCOUNT":
      return <AccountStatusBadge status={hit.status} />;
    case "DEAL":
      return <StageBadge name={hit.status.name} type={hit.status.type} />;
    case "QUOTATION":
      return <DocumentStatusBadge status={hit.status} />;
    case "PROFORMA":
      return <ProformaStatusBadge state={hit.status} />;
    case "CONTACT":
      return null;
  }
}

/** One result: kind icon, title, a muted second line and the record's own status badge. */
export function SearchResultRow({ hit }: { hit: SearchHit }) {
  const second = [hit.subtitle, hit.detail].filter(Boolean).join(" · ");
  return (
    <>
      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground max-md:size-9">
        <HugeiconsIcon
          icon={SEARCH_KIND_ICON[hit.kind]}
          strokeWidth={2}
          className="size-4"
          aria-hidden
        />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-sm font-medium">{hit.title}</span>
        {second ? (
          <span className="truncate text-xs text-muted-foreground">
            {second}
          </span>
        ) : null}
      </span>
      <span className="shrink-0">
        <HitBadge hit={hit} />
      </span>
    </>
  );
}
