/**
 * The words around a document request (plan 25, 5.13 and 5.14). Pure: no
 * database, no clock. The template file holds the fixed sentences; this turns
 * rows into the blocks it prints and chooses who replies go to.
 */
import { longDate } from '../document-html/format';
import type {
  ClientCheckedItem,
  DocumentClientMessage,
  DocumentRequestBlock,
} from '../reminders/reminder.types';

export type ReplyPerson = { email: string; isActive: boolean };

/**
 * Reply-to of the first email: the person who asked when active, else the
 * person doing the work when active, else the company profile email.
 */
export function firstEmailReplyTo(input: {
  requester: ReplyPerson;
  assignee: ReplyPerson;
  companyEmail: string | null;
}): string | null {
  if (input.requester.isActive) return input.requester.email;
  if (input.assignee.isActive) return input.assignee.email;
  return input.companyEmail;
}

/** The block of one request, in words. `sendBy` and `askedOn` are YYYY-MM-DD. */
export function documentBlock(input: {
  service: string;
  period: string;
  message: string;
  sendBy: string | null;
  askedOn: string;
}): DocumentRequestBlock {
  return {
    service: input.service,
    period: input.period,
    message: input.message,
    sendBy: input.sendBy === null ? null : longDate(input.sendBy),
    askedOn: longDate(input.askedOn),
  };
}

/**
 * The reminder for one contact: blocks oldest first. Reply-to is the person
 * doing the work when they are active and the same for every block, else the
 * company's profile email.
 */
export function renderDocumentMessage(
  items: readonly ClientCheckedItem[],
): DocumentClientMessage {
  const documents = items
    .flatMap((item) => (item.template === 'DOCUMENT_REQUEST' ? [item] : []))
    .sort((a, b) => a.sortKey - b.sortKey || (a.eventId < b.eventId ? -1 : 1));
  const first = documents[0];
  const owners = new Set(documents.map((item) => item.owner?.id ?? null));
  const shared = owners.size === 1 && first !== undefined ? first.owner : null;
  return {
    template: 'DOCUMENT_REQUEST',
    company: first?.company ?? '',
    replyTo: shared?.email ?? first?.companyEmail ?? null,
    blocks: documents.map((item) => item.block),
  };
}
