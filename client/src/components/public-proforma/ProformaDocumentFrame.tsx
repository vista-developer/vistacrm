"use client";

import {
  PublicDocumentFrame,
  type PublicDocumentTexts,
} from "@/components/public/PublicDocumentFrame";
import { useGetPublicProformaDocumentQuery } from "@/store/api/publicProformaApi";

const TEXTS: PublicDocumentTexts = {
  heading: "Full proforma invoice",
  open: "Show the document",
  close: "Hide the document",
  frameTitle: "Proforma invoice document",
  loading: "Loading the proforma invoice",
  failed: "The proforma invoice could not be loaded.",
};

/** The proforma invoice as it was sent, in the shared sandboxed frame. */
export function ProformaDocumentFrame({ linkVersion }: { linkVersion: number }) {
  return (
    <PublicDocumentFrame
      linkVersion={linkVersion}
      texts={TEXTS}
      useDocument={useGetPublicProformaDocumentQuery}
    />
  );
}
