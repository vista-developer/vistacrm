import { can } from "@/lib/permissions";
import type { MeResponse, NotificationKind } from "@/types";
import { dateFormatters } from "@/lib/company-time";
import { relativeTime } from "@/lib/relative-time";

const WEEK_MS = 7 * 86_400_000;

/** "2 hours ago"; over a week, the date in the company's time zone. */
export function formatNotificationTime(
  at: string,
  timeZone: string,
  now = Date.now(),
): string {
  const time = new Date(at);
  if (now - time.getTime() > WEEK_MS) return dateFormatters(timeZone).day.format(time);
  return relativeTime(time, now);
}

/** Wording for each kind of notice in the settings table. Exhaustive: a new kind fails to compile here. */
export const NOTIFICATION_KIND_LABELS: Record<NotificationKind, string> = {
  FOLLOW_UP_DUE: "A follow-up is due",
  NEW_LEAD: "A new lead to assign",
  LEAD_ASSIGNED: "You were given a lead",
  QUOTATION_EXPIRY: "A quotation is about to expire",
  QUOTATION_NO_RESPONSE: "A quotation has had no reply",
  QUOTATION_ACCEPTED: "A quotation was accepted",
  PROFORMA_ATTENTION: "A proforma needs you",
  PAYMENT_RECEIVED: "A payment came in",
  PAYMENT_DUE: "A payment is due",
  PAYMENT_OVERDUE: "A payment is late",
  SERVICE_DUE: "Service work is due",
  SERVICE_OVERDUE: "Service work is late",
  DOCUMENT_REQUEST: "Documents were requested",
  INTEGRATION_ATTENTION: "An integration needs attention",
};

/** The fixed order of the settings table (plan 28c 5.9). */
export const PREFERENCE_GROUPS: readonly {
  title: string;
  kinds: readonly NotificationKind[];
}[] = [
  { title: "Follow-ups", kinds: ["FOLLOW_UP_DUE"] },
  { title: "Leads", kinds: ["NEW_LEAD", "LEAD_ASSIGNED"] },
  {
    title: "Quotations",
    kinds: ["QUOTATION_EXPIRY", "QUOTATION_NO_RESPONSE", "QUOTATION_ACCEPTED"],
  },
  { title: "Proformas", kinds: ["PROFORMA_ATTENTION"] },
  {
    title: "Payments",
    kinds: ["PAYMENT_RECEIVED", "PAYMENT_DUE", "PAYMENT_OVERDUE"],
  },
  { title: "Service work", kinds: ["SERVICE_DUE", "SERVICE_OVERDUE"] },
  { title: "Integrations", kinds: ["INTEGRATION_ATTENTION"] },
];

/**
 * Presentation only: hides rows a person can never receive. The server decides who gets what.
 */
export function kindApplies(
  me: MeResponse | undefined,
  kind: NotificationKind,
): boolean {
  switch (kind) {
    case "INTEGRATION_ATTENTION":
      return can(me, "INTEGRATIONS", "configure");
    case "NEW_LEAD":
    case "LEAD_ASSIGNED":
      return can(me, "LEADS", "view");
    default:
      return true;
  }
}

/** Only on the same origin, never a protocol-relative or absolute URL. */
export function isSafeAppPath(link: unknown): link is string {
  return (
    typeof link === "string" &&
    link.startsWith("/") &&
    !link.startsWith("//") &&
    !/[\\\u0000-\u001f]/.test(link)
  );
}
