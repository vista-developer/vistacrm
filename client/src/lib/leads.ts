import { relativeTime } from "@/lib/relative-time";
import type { LeadStatus, LeadUnqualifiedReason } from "@/types";

export const LEAD_STATUS_LABEL: Record<LeadStatus, string> = {
  NEW: "New",
  ATC: "Attempted to contact",
  CONTACTED: "Contacted",
  QUALIFIED: "Qualified",
  UNQUALIFIED: "Unqualified",
  CONVERTED: "Converted",
};

/** The path a lead normally follows, in order. Unqualified and Converted sit outside it. */
export const LEAD_PATH_STATUSES = [
  "NEW",
  "ATC",
  "CONTACTED",
  "QUALIFIED",
] as const;
export type LeadPathStatus = (typeof LEAD_PATH_STATUSES)[number];

/** Statuses staff can set (never Converted). */
export const LEAD_SETTABLE_STATUSES = [
  ...LEAD_PATH_STATUSES,
  "UNQUALIFIED",
] as const;

export const LEAD_UNQUALIFIED_REASON_LABEL: Record<
  LeadUnqualifiedReason,
  string
> = {
  NOT_INTERESTED: "Not interested",
  NO_BUDGET: "No budget",
  SERVICE_NOT_OFFERED: "We don't offer this service",
  CHOSE_ANOTHER_FIRM: "Chose another firm",
  UNREACHABLE: "Could not reach them",
  DUPLICATE: "Duplicate",
  INVALID_DETAILS: "Wrong or fake details",
  OTHER: "Other",
};

export const LEAD_UNQUALIFIED_REASONS = Object.keys(
  LEAD_UNQUALIFIED_REASON_LABEL,
) as LeadUnqualifiedReason[];

const HINT: Partial<Record<LeadStatus, string>> = {
  NEW: "Make first contact.",
  ATC: "Try to reach them again.",
  CONTACTED: "Decide if they are a good fit.",
};

function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? name;
}

/**
 * The muted line under the status path: what happened last, then what to do next.
 * "Last note by Sara, yesterday. Try to reach them again."
 */
export function leadNextStep(
  status: LeadStatus,
  lastNote: { authorName: string; createdAt: string } | null,
  now = Date.now(),
): string {
  const parts: string[] = [];
  if (lastNote) {
    parts.push(
      `Last note by ${firstName(lastNote.authorName)}, ${relativeTime(lastNote.createdAt, now)}.`,
    );
  }
  const hint = HINT[status];
  if (hint) parts.push(hint);
  return parts.join(" ");
}

/** Comma-separated URL spelling of a status filter ("atc"). */
export function statusToParam(status: LeadStatus): string {
  return status.toLowerCase();
}
