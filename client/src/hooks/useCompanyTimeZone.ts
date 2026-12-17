"use client";

import { DEFAULT_TIME_ZONE } from "@/lib/company-time";
import { useGetMeQuery } from "@/store/api/authApi";

/** The firm's IANA time zone, which every clock time in the app is shown in. */
export function useCompanyTimeZone(): string {
  const { data: me } = useGetMeQuery();
  return me?.company.timezone ?? DEFAULT_TIME_ZONE;
}
