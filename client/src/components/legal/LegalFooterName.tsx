"use client";

import { useGetLegalEntityQuery } from "@/store/api/legalApi";

/** The firm's legal name for the footer; nothing while it loads or if it cannot be loaded. */
export function LegalFooterName() {
  const { data } = useGetLegalEntityQuery();
  return data ? <span>{data.legalName}</span> : null;
}
