"use client";

import { useCallback } from "react";
import { useCompanyTimeZone } from "@/hooks/useCompanyTimeZone";
import { companyParts } from "@/lib/company-time";
import { formatDay } from "@/lib/deals";

/** Formats an instant (ISO text) as a calendar day ("17 Dec 2026") in the company's time zone. */
export function useInstantDay(): (at: string) => string {
  const zone = useCompanyTimeZone();
  return useCallback((at) => formatDay(companyParts(at, zone).date), [zone]);
}
