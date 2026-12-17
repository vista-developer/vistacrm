"use client";

import { useGetMeQuery } from "@/store/api/authApi";

/**
 * Today as "YYYY-MM-DD" in the company's time zone, not the browser's, so everyone in the firm
 * agrees on which day it is.
 */
export function useCompanyToday(): string {
  const { data: me } = useGetMeQuery();
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: me?.company.timezone ?? "Asia/Dubai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const part = (type: "year" | "month" | "day") =>
    parts.find((p) => p.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}
