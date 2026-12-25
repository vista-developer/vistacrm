import type {
  MetaEventItem,
  MetaEventStatus,
  MetaFieldTarget,
  MetaFormProblem,
  MetaIgnoreReason,
  MetaIntegrationState,
  MetaProblem,
  MetaQuestion,
} from "@/types";

/** Plain words for each reason Facebook access stopped working (section 6.3 of plan 28). */
export const META_PROBLEM_TEXT: Record<MetaProblem, string> = {
  TOKEN_INVALID:
    "Facebook stopped accepting the connection, for example after a password change. Reconnect to keep receiving leads. Leads that arrive meanwhile are kept and added after you reconnect.",
  PERMISSIONS_MISSING:
    "Facebook did not give the app every permission it needs. Reconnect and allow them all. Leads that arrive meanwhile are kept and added after you reconnect.",
  APP_REMOVED:
    "The app was removed from the Facebook account. Reconnect to keep receiving leads. Leads that arrive meanwhile are kept and added after you reconnect.",
  LEADS_ACCESS_DENIED:
    "The Facebook Page does not let this app read its leads. In Meta Business settings, allow the app under Leads access, then reconnect. Leads that arrive meanwhile are kept.",
  DATA_ACCESS_EXPIRED:
    "Facebook's access to your data has run out. Reconnect to keep receiving leads. Leads that arrive meanwhile are kept and added after you reconnect.",
};

export const META_FORM_PROBLEM_TEXT: Record<MetaFormProblem, string> = {
  NO_HOLDING_PERSON: "No holding person",
  HOLDING_PERSON_CANNOT_OWN: "The holding person can no longer hold leads",
  SOURCE_INACTIVE: "Lead source is switched off",
  FORM_NOT_ACTIVE_AT_META: "This form is not active at Facebook",
};

export const META_IGNORE_TEXT: Record<MetaIgnoreReason, string> = {
  FORM_OFF: "Skipped: the form was switched off",
  PAGE_OFF: "Skipped: the Page was switched off",
  DISCONNECTED: "Skipped: Facebook was disconnected",
  DELETED_AT_META: "Skipped: Facebook no longer has this lead",
};

export const META_EVENT_STATUS_LABEL: Record<MetaEventStatus, string> = {
  DONE: "Added",
  PENDING: "Waiting",
  IGNORED: "Skipped",
  FAILED: "Failed",
};

export const META_EVENT_STATUS_CHOICES = (
  ["DONE", "PENDING", "IGNORED", "FAILED"] as const
).map((value) => ({ value, label: META_EVENT_STATUS_LABEL[value] }));

export const isMetaEventStatus = (value: string): value is MetaEventStatus =>
  value in META_EVENT_STATUS_LABEL;

/** Where one answer can go. The order is the order of the choices. */
export const META_FIELD_TARGET_OPTIONS: {
  value: MetaFieldTarget;
  label: string;
}[] = [
  { value: "NAME", label: "Name" },
  { value: "FIRST_NAME", label: "First name" },
  { value: "LAST_NAME", label: "Last name" },
  { value: "EMAIL", label: "Email" },
  { value: "PHONE", label: "Phone" },
  { value: "COMPANY_NAME", label: "Company" },
  { value: "JOB_TITLE", label: "Job title" },
  { value: "REQUIREMENT", label: "What they need" },
  { value: "IGNORE", label: "Don't keep" },
];

const TARGET_LABEL = new Map(
  META_FIELD_TARGET_OPTIONS.map((o) => [o.value, o.label]),
);
export const metaTargetLabel = (target: MetaFieldTarget): string =>
  TARGET_LABEL.get(target) ?? target;

/** Targets that fill a lead field and can be used by at most one question. */
const SINGLE_TARGETS: MetaFieldTarget[] = [
  "NAME",
  "FIRST_NAME",
  "LAST_NAME",
  "EMAIL",
  "PHONE",
  "COMPANY_NAME",
  "JOB_TITLE",
];

/**
 * The default for a question, from the type Facebook sends (section 5.9 of plan 28). A second
 * email or phone question goes to What they need. Used only to pre-fill questions the form has no
 * saved choice for.
 */
export function defaultTargets(
  questions: MetaQuestion[],
): Record<string, MetaFieldTarget> {
  const wanted: Record<string, MetaFieldTarget> = {
    FULL_NAME: "NAME",
    FIRST_NAME: "FIRST_NAME",
    LAST_NAME: "LAST_NAME",
    EMAIL: "EMAIL",
    WORK_EMAIL: "EMAIL",
    PHONE: "PHONE",
    WORK_PHONE_NUMBER: "PHONE",
    COMPANY_NAME: "COMPANY_NAME",
    JOB_TITLE: "JOB_TITLE",
  };
  const used = new Set<MetaFieldTarget>();
  const out: Record<string, MetaFieldTarget> = {};
  for (const q of questions) {
    const target = wanted[q.type.toUpperCase()];
    if (target && !used.has(target)) {
      used.add(target);
      out[q.key] = target;
    } else {
      out[q.key] = "REQUIREMENT";
    }
  }
  return out;
}

/** One target per question key: the saved choice, else the default. */
export function initialTargets(
  questions: MetaQuestion[],
  saved: { key: string; target: MetaFieldTarget }[],
): Record<string, MetaFieldTarget> {
  const defaults = defaultTargets(questions);
  const savedByKey = new Map(saved.map((s) => [s.key, s.target]));
  const out: Record<string, MetaFieldTarget> = {};
  for (const q of questions) out[q.key] = savedByKey.get(q.key) ?? defaults[q.key];
  return out;
}

/** The first problem with a mapping, in plain words, or null. Mirrors the server's checks (5.8). */
export function mappingProblem(
  targets: Record<string, MetaFieldTarget>,
  enabled: boolean,
): string | null {
  const values = Object.values(targets);
  for (const single of SINGLE_TARGETS) {
    if (values.filter((v) => v === single).length > 1) {
      return `Only one question can go to ${metaTargetLabel(single)}.`;
    }
  }
  if (
    values.includes("NAME") &&
    (values.includes("FIRST_NAME") || values.includes("LAST_NAME"))
  ) {
    return "Use full name or first and last name, not both.";
  }
  if (
    enabled &&
    !values.some((v) => v === "NAME" || v === "FIRST_NAME" || v === "EMAIL" || v === "PHONE")
  ) {
    return "Map at least a name, email or phone.";
  }
  return null;
}

export function platformLabel(platform: MetaEventItem["platform"]): string {
  return platform === "ig" ? "Instagram" : platform === "fb" ? "Facebook" : "Not known";
}

/** What the Details column says for one received lead. */
export function eventDetail(event: MetaEventItem): string | null {
  if (event.status === "IGNORED") {
    return event.ignoredReason ? META_IGNORE_TEXT[event.ignoredReason] : "Skipped";
  }
  if (event.status === "FAILED") {
    return event.errorText ?? "Could not be added";
  }
  if (event.status === "PENDING") {
    return event.errorText
      ? `Waiting to try again: ${event.errorText}`
      : "Waiting to be added";
  }
  return null;
}

export type IntegrationBadgeState =
  | "NOT_SET_UP"
  | "NOT_CONNECTED"
  | "CONNECTED"
  | "NEEDS_ATTENTION";

export function integrationBadgeState(
  state: Pick<MetaIntegrationState, "configured" | "status">,
): IntegrationBadgeState {
  if (!state.configured) return "NOT_SET_UP";
  if (state.status === "CONNECTED") return "CONNECTED";
  if (state.status === "NEEDS_RECONNECT") return "NEEDS_ATTENTION";
  return "NOT_CONNECTED";
}

/** The Meta integration page, where the callback sends the person afterwards. */
export const META_INTEGRATION_PATH = "/settings/integrations/meta";
