/**
 * The emails a client's contact gets when the firm asks for documents for a
 * piece of service work (plan 25, 5.14). Fixed wording, approved by the
 * developer (2026-12-23): there is no editable text yet. Plain text and escaped
 * HTML. The staff member's own words keep their line breaks and are escaped; no
 * link is added and none is made clickable, nothing is attached, and the
 * work's own due date is never written.
 */

/** One piece of work in an email. Already in words. */
export type DocumentEmailBlock = {
  service: string;
  /** "Jan-Mar 2027", or "One-time". */
  period: string;
  /** What the staff member asked for, as written. */
  message: string;
  /** "20 Feb 2027", when the staff member set a date. */
  sendBy: string | null;
  /** "3 Feb 2027". */
  askedOn: string;
};

/** The first email. It goes to every document contact at once. */
export type DocumentRequestEmailInput = {
  /** The company legal name. */
  company: string;
  /** The staff member who asked. */
  requester: string;
  /** The requester's own signature (plan 28d), plain text; null for none. */
  signature?: string | null;
  /** The contact's name when the email goes to one person; null for several. */
  name: string | null;
  block: Pick<DocumentEmailBlock, 'service' | 'period' | 'message' | 'sendBy'>;
};

/** The reminder: one email per contact, for one or more open requests. */
export type DocumentReminderEmailInput = {
  company: string;
  blocks: readonly DocumentEmailBlock[];
};

export const DOCUMENT_EMAIL_REPLY_LINE =
  'You can reply to this email with the documents attached.';
export const DOCUMENT_EMAIL_FOOTER =
  'If you have already sent these, thank you, and please ignore this message.';
const ONE_TIME = 'One-time';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function oneLine(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

/** The staff member's words with plain line breaks and no blank edges. */
function body(value: string): string {
  return value.replace(/\r\n?/g, '\n').trim();
}

/** " for Jan-Mar 2027"; nothing for work that has no period. */
function forPeriod(period: string): string {
  return period === ONE_TIME ? '' : ` for ${period}`;
}

/** " (Jan-Mar 2027)" in a subject; nothing for work that has no period. */
function inBrackets(period: string): string {
  return period === ONE_TIME ? '' : ` (${period})`;
}

function sendByLine(sendBy: string | null): string | null {
  return sendBy === null ? null : `Please send them by ${sendBy}.`;
}

/** Lines of text become paragraphs; a paragraph keeps its own line breaks. */
function render(
  subject: string,
  paragraphs: readonly string[],
): { subject: string; text: string; html: string } {
  return {
    subject: oneLine(subject),
    text: paragraphs.join('\n\n'),
    html: paragraphs
      .map(
        (paragraph) => `<p>${escapeHtml(paragraph).replace(/\n/g, '<br>')}</p>`,
      )
      .join('\n'),
  };
}

function compact(items: readonly (string | null)[]): string[] {
  return items.filter((item): item is string => item !== null);
}

/** The first email: "Documents needed for your {service} ({period})". */
export function documentRequestEmail(input: DocumentRequestEmailInput): {
  subject: string;
  text: string;
  html: string;
} {
  const { block } = input;
  return render(
    `Documents needed for your ${block.service}${inBrackets(block.period)}`,
    compact([
      input.name === null ? 'Hello,' : `Dear ${input.name},`,
      `To prepare your ${block.service}${forPeriod(block.period)}, we need the following from you:`,
      body(block.message),
      sendByLine(block.sendBy),
      DOCUMENT_EMAIL_REPLY_LINE,
      DOCUMENT_EMAIL_FOOTER,
      [input.requester, input.signature ?? null, input.company]
        .filter((line): line is string => line !== null)
        .join('\n'),
    ]),
  );
}

/** A reminder for one request, or for several (one email per contact). `name` is the contact's. */
export function documentReminderEmail(
  input: DocumentReminderEmailInput,
  name: string,
): { subject: string; text: string; html: string } {
  const [first] = input.blocks;
  const closing = [
    DOCUMENT_EMAIL_REPLY_LINE,
    DOCUMENT_EMAIL_FOOTER,
    input.company,
  ];
  if (input.blocks.length === 1 && first !== undefined) {
    return render(
      `Reminder: documents needed for your ${first.service}${inBrackets(first.period)}`,
      compact([
        `Dear ${name}, on ${first.askedOn} we asked you for documents for your ${first.service}${forPeriod(first.period)}, and we have not received them yet:`,
        body(first.message),
        sendByLine(first.sendBy),
        ...closing,
      ]),
    );
  }
  return render(
    `Reminder: documents needed by ${input.company}`,
    compact([
      `Dear ${name}, we are still waiting for documents for ${input.blocks.length} pieces of work:`,
      ...input.blocks.flatMap((block) =>
        compact([
          `${block.service}${forPeriod(block.period)}, asked on ${block.askedOn}:\n${body(block.message)}`,
          sendByLine(block.sendBy),
        ]),
      ),
      ...closing,
    ]),
  );
}
