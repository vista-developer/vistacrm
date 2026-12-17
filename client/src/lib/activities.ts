import {
  Call02Icon,
  Mail01Icon,
  Note01Icon,
  UserGroupIcon,
  WhatsappIcon,
} from "@hugeicons/core-free-icons";
import type {
  ActivityType,
  ReassignEntity,
  TimelineActivity,
  TimelineItem,
} from "@/types";

export const ACTIVITY_ICON = {
  NOTE: Note01Icon,
  CALL: Call02Icon,
  WHATSAPP: WhatsappIcon,
  MEETING: UserGroupIcon,
  EMAIL: Mail01Icon,
} satisfies Record<ActivityType, typeof Note01Icon>;

/** Lower-case word for sentences ("Delete this call?"). */
export const ACTIVITY_NOUN: Record<ActivityType, string> = {
  NOTE: "note",
  CALL: "call",
  WHATSAPP: "WhatsApp message",
  MEETING: "meeting",
  EMAIL: "email",
};

/** "Sara added a note", "Sara logged a call". The name goes in front. */
export const ACTIVITY_VERB: Record<ActivityType, string> = {
  NOTE: "added a note",
  CALL: "logged a call",
  WHATSAPP: "logged a WhatsApp message",
  MEETING: "logged a meeting",
  EMAIL: "logged an email",
};

/** The record kind as staff see it ("Company", not Account). */
export const ENTITY_LABEL: Record<ReassignEntity, string> = {
  LEADS: "Lead",
  ACCOUNTS: "Company",
  CONTACTS: "Contact",
  DEALS: "Deal",
};

export function entityHref(entity: ReassignEntity, id: string): string {
  const base = {
    LEADS: "/leads",
    ACCOUNTS: "/companies",
    CONTACTS: "/contacts",
    DEALS: "/deals",
  }[entity];
  return `${base}/${id}`;
}

/** What shows next to a name: "Sara" or "Sara (inactive)". */
export function authorName(activity: TimelineActivity): string {
  return `${activity.author.name}${activity.author.isActive ? "" : " (inactive)"}`;
}

/** The key that tells a repeated item from a new one when pages overlap. */
export function timelineKey(item: TimelineItem): string {
  return `${item.kind}:${item.id}`;
}
