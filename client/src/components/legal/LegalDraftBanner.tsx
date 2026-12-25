"use client";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { isLegalDraft } from "@/lib/legal/legal-status";
import { useGetLegalEntityQuery } from "@/store/api/legalApi";

/** Shown on every legal page until the text is approved (`LEGAL_TEXT_STATUS`). */
export function LegalDraftBanner() {
  const { data } = useGetLegalEntityQuery();
  if (!isLegalDraft()) return null;
  return (
    <Alert role="note" className="print:border print:bg-transparent">
      <AlertDescription>
        <span className="font-medium">Draft</span> — this text is being reviewed
        by {data?.legalName ?? "the firm"} and may change.
      </AlertDescription>
    </Alert>
  );
}
