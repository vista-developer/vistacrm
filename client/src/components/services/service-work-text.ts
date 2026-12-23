import { NO_CLIENT_ACCESS, servicePeriodLabel } from "@/lib/service-work";
import type { ServiceWorkCard } from "@/types";

/** "VAT return filing · Jan–Mar 2027". */
export function workTitle(
  work: Pick<ServiceWorkCard, "service" | "periodStart" | "periodEnd">,
): string {
  return `${work.service.name} · ${servicePeriodLabel(work.periodStart, work.periodEnd)}`;
}

/** The client's name, or the words for one the reader cannot see. */
export function workClientName(work: Pick<ServiceWorkCard, "client">): string {
  return work.client.name ?? NO_CLIENT_ACCESS;
}
