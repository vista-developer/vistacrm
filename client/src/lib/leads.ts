import { ACTIVITY_NOUN } from "@/lib/activities";
import { relativeTime } from "@/lib/relative-time";
import type { ActivityType, LeadStatus, LeadUnqualifiedReason } from "@/types";

export const LEAD_STATUS_LABEL: Record<LeadStatus, string> = {
  NEW: "New",
  ATC: "Attempted to contact",
  CONTACTED: "Contacted",
  QUALIFIED: "Qualified",
  UNQUALIFIED: "Unqualified",
  JUNK: "Junk",
  CONVERTED: "Converted",
};

/** The path a lead normally follows, in order. Unqualified, Junk and Converted sit outside it. */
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
  "JUNK",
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
  SPAM: "Spam",
  INVALID_DETAILS: "Wrong or fake details",
  JOB_SEEKER: "Job seeker",
  COMPETITOR: "Competitor",
  AFFILIATE: "Affiliate",
  OTHER: "Other",
};

/** Statuses that take a lead off the path and need a reason. */
export type LeadClosedStatus = "UNQUALIFIED" | "JUNK";

export function isLeadClosed(status: LeadStatus): status is LeadClosedStatus {
  return status === "UNQUALIFIED" || status === "JUNK";
}

/** The reasons each status offers. Matches server/src/leads/lead-status.ts. */
export const LEAD_CLOSED_REASONS: Record<
  LeadClosedStatus,
  readonly LeadUnqualifiedReason[]
> = {
  UNQUALIFIED: [
    "NOT_INTERESTED",
    "NO_BUDGET",
    "SERVICE_NOT_OFFERED",
    "CHOSE_ANOTHER_FIRM",
    "UNREACHABLE",
    "DUPLICATE",
    "OTHER",
  ],
  JUNK: [
    "SPAM",
    "INVALID_DETAILS",
    "JOB_SEEKER",
    "COMPETITOR",
    "AFFILIATE",
    "OTHER",
  ],
};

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
 * "Last call by Sara, yesterday. Try to reach them again." With an open follow-up, its
 * sentence ("Next: call tomorrow.") takes the place of the general hint.
 */
export function leadNextStep(
  status: LeadStatus,
  last: { type: ActivityType; authorName: string; at: string } | null,
  followUpHint: string | null = null,
  now = Date.now(),
): string {
  const parts: string[] = [];
  if (last) {
    parts.push(
      `Last ${ACTIVITY_NOUN[last.type]} by ${firstName(last.authorName)}, ${relativeTime(last.at, now)}.`,
    );
  }
  const hint = followUpHint ?? HINT[status];
  if (hint) parts.push(hint);
  return parts.join(" ");
}

/** Comma-separated URL spelling of a status filter ("atc"). */
export function statusToParam(status: LeadStatus): string {
  return status.toLowerCase();
}
