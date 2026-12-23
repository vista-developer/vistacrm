import { formatSendTime } from "@/lib/reminders";
import type {
  DocumentAskTo,
  DocumentRequestEmailState,
  DocumentRequestView,
  ReminderRuleItem,
} from "@/types";

/** True for a request that is still open (the server may also send the latest closed one). */
export function hasOpenDocumentRequest(
  request: DocumentRequestView | null,
): boolean {
  return request !== null && !request.closedAt;
}

const contacts = (count: number) =>
  `${count} ${count === 1 ? "contact" : "contacts"}`;

/**
 * Who a request goes to: the names the reader may see, else "the client's main contact" (nobody is
 * marked Sends documents) or "2 contacts at this client" (names hidden from this reader).
 */
export function describeAskTo(askTo: DocumentAskTo): string {
  if (askTo.names.length > 0 && askTo.names.length >= askTo.count) {
    return askTo.names.join(", ");
  }
  if (!askTo.documentsContacts && askTo.count === 1) {
    return "the client's main contact";
  }
  return `${contacts(askTo.count)} at this client`;
}

/**
 * The muted line under the ask form, from the documents schedule: "If they don't reply, they are
 * reminded 3, 7 and 14 days after asking, at 9:00 AM, until this work moves on. Replies come to
 * you." Without Reminders access the schedule is unknown, so the line stays general.
 */
export function describeDocumentSchedule(
  rule: ReminderRuleItem | null,
  canRead: boolean,
): string {
  const replies = "Replies come to you.";
  if (!canRead) {
    return `If they don't reply, they may be reminded until this work moves on. ${replies}`;
  }
  if (!rule || !rule.isActive) return `They are not reminded. ${replies}`;
  const time = rule.sendTime ? `, at ${formatSendTime(rule.sendTime)}` : "";
  if (rule.timing === "DAILY") {
    const from = rule.offsetDays ?? 1;
    return `If they don't reply, they are reminded every working day from ${from} ${from === 1 ? "day" : "days"} after asking${time}, until this work moves on. ${replies}`;
  }
  const days = [...rule.offsetDaysList].sort((a, b) => a - b);
  const list =
    days.length <= 1
      ? days.join("")
      : `${days.slice(0, -1).join(", ")} and ${days[days.length - 1]}`;
  const unit = days.length === 1 && days[0] === 1 ? "day" : "days";
  return `If they don't reply, they are reminded ${list} ${unit} after asking${time}, until this work moves on. ${replies}`;
}

/** What the first email did, in plain words, for the toast and the sheet. */
export const DOCUMENT_EMAIL_STATE_TEXT: Record<
  Exclude<DocumentRequestEmailState, "SENT">,
  string
> = {
  NOT_SENT: "The email could not be sent. You can send it again.",
  MAIL_OFF: "Email is not set up, so the client was not emailed.",
  NOT_DELIVERED: "The email could not be delivered.",
  MAY_NOT_HAVE_ARRIVED: "The email may not have arrived.",
};

/** The toast after asking or sending again. */
export function documentEmailOutcome(
  request: DocumentRequestView | null,
): { ok: boolean; text: string } {
  if (!request) return { ok: true, text: "Request saved" };
  if (request.email.state === "SENT") {
    return {
      ok: true,
      text: `Sent to ${contacts(request.email.contacts)}`,
    };
  }
  return { ok: false, text: DOCUMENT_EMAIL_STATE_TEXT[request.email.state] };
}
