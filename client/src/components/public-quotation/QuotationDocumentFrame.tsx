"use client";

import {
  PublicDocumentFrame,
  type PublicDocumentTexts,
} from "@/components/public/PublicDocumentFrame";
import { useGetPublicQuotationDocumentQuery } from "@/store/api/publicQuotationApi";

const TEXTS: PublicDocumentTexts = {
  heading: "Full quotation",
  open: "View full quotation",
  close: "Hide full quotation",
  frameTitle: "Quotation document",
  loading: "Loading the quotation",
  failed: "The quotation could not be loaded.",
};

/** The quotation as it was sent, in the shared sandboxed frame. */
export function QuotationDocumentFrame({ linkVersion }: { linkVersion: number }) {
  return (
    <PublicDocumentFrame
      linkVersion={linkVersion}
      texts={TEXTS}
      useDocument={useGetPublicQuotationDocumentQuery}
    />
  );
}
