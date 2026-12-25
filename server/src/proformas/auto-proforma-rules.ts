/**
 * The rules of the automatic first proforma (plan 20, 5.8). Pure: no clock, no
 * database, no mail. The service loads the facts and acts on what this says.
 */
import {
  AUTO_PROFORMA_MAX_ATTEMPTS,
  AUTO_PROFORMA_RETRY_MINUTES,
} from '../common/constants';
import type {
  AutoProformaReason,
  AutoProformaStatus,
} from '../generated/prisma/client';

const MINUTE_MS = 60_000;

/**
 * When the next try may run after the failure of try number `attempts`
 * (1-based), or null when the tries are used up and the job must end.
 */
export function nextRunAfter(attempts: number, now: Date): Date | null {
  if (attempts >= AUTO_PROFORMA_MAX_ATTEMPTS) return null;
  const minutes = AUTO_PROFORMA_RETRY_MINUTES[Math.max(0, attempts - 1)];
  if (minutes === undefined) return null;
  return new Date(now.getTime() + minutes * MINUTE_MS);
}

/** Every reason, with the words staff read and whether a person is told by the bell. */
export type ReasonInfo = { bell: boolean; words: string | null };

export function reasonInfo(
  reason: AutoProformaReason,
  context: { hasDraft: boolean },
): ReasonInfo {
  switch (reason) {
    case 'PAID_BEFORE_EMAIL':
      return {
        bell: false,
        words: 'The client paid before the email went out, so none was sent',
      };
    case 'STAFF':
    case 'ZERO_TOTAL':
    case 'DEAL_CLOSED':
    case 'ALREADY_PAID':
      return { bell: false, words: null };
    case 'ALREADY_SENT':
      return {
        bell: true,
        words:
          'A proforma for the first payment was already sent. Check that its amount is still right',
      };
    case 'ALREADY_DRAFT':
      return {
        bell: true,
        words:
          'A draft proforma was made before the client accepted. Delete it, then create the proforma again',
      };
    case 'NO_WAY_TO_PAY':
      return {
        bell: true,
        words:
          'The proforma was not sent: there are no bank details, and online payment is not available. Add the bank details in Settings > Company, then send it',
      };
    case 'NUMBERING':
      return {
        bell: true,
        words:
          'The proforma number could not be made. Check the numbering in Settings > Proformas, then create the proforma',
      };
    case 'MAKE_FAILED':
      return {
        bell: true,
        words: context.hasDraft
          ? 'The PDF could not be made. Send the proforma yourself'
          : 'The proforma could not be made. Create it yourself',
      };
    case 'NO_RECIPIENT':
      return {
        bell: true,
        words:
          'No contact has an email address. Add one, then send the proforma again',
      };
    case 'MAIL_OFF':
      return {
        bell: true,
        words:
          'Email is not set up, so the client got no email. Send them the PDF or the link yourself',
      };
    case 'MAIL_FAILED':
      return {
        bell: true,
        words:
          "The email could not be delivered. Check the contact's address and the email settings, then send the proforma again",
      };
    case 'AMOUNT_DIFFERS':
      return {
        bell: true,
        words:
          'The automatic proforma for this period did not match its amount, so it was not made. Create it from the period',
      };
    case 'MAIL_UNKNOWN':
      return {
        bell: true,
        words:
          'The email may not have arrived. Ask the client, or send the proforma again',
      };
    default: {
      const unreachable: never = reason;
      return unreachable;
    }
  }
}

/** What the staff pages show of the job (`AutoProformaView`). */
export type AutoProformaViewData = {
  status: AutoProformaStatus;
  message: string | null;
  emailedAt: string | null;
};

export function autoView(
  row: {
    status: AutoProformaStatus;
    reason: AutoProformaReason | null;
    emailedAt: Date | null;
  },
  context: { hasDraft: boolean },
): AutoProformaViewData {
  const message =
    row.status === 'PENDING' || row.reason === null
      ? null
      : reasonInfo(row.reason, context).words;
  return {
    status: row.status,
    message,
    emailedAt: row.emailedAt?.toISOString() ?? null,
  };
}

export { mailOutcome, type MailOutcome } from '../mail/mail-outcome';

export type RecipientCandidate = {
  id: string;
  name: string;
  email: string;
};

/**
 * Who the automatic email goes to: the contacts the quotation was emailed to
 * (already looked up, archived and email-less ones left out, in order), else
 * the deal's primary contact. Empty when neither has an address.
 */
export function chooseRecipients(
  sentTo: readonly RecipientCandidate[],
  primary: RecipientCandidate | null,
): RecipientCandidate[] {
  if (sentTo.length > 0) return [...sentTo];
  return primary === null ? [] : [primary];
}

/** `{name}`: the primary contact when among the recipients, else the first recipient. */
export function nameFor(
  recipients: readonly RecipientCandidate[],
  primaryId: string | null,
): string {
  const primary = recipients.find((entry) => entry.id === primaryId);
  return (primary ?? recipients[0])?.name ?? '';
}

export type SenderCandidate = {
  name: string;
  email: string;
  isActive: boolean;
  /** Plan 28d, Q2: the person's own email signature. */
  emailSignature?: string | null;
};

/**
 * `{sender}`, reply-to and the signature: the person who sent the quotation if
 * still active, else the deal owner if active, else the company's own name and
 * email with no signature (plan 28d, Q2).
 */
export function chooseSender(
  quotationSender: SenderCandidate | null,
  dealOwner: SenderCandidate | null,
  company: { name: string; email: string | null },
): { name: string; email: string | null; signature: string | null } {
  if (quotationSender !== null && quotationSender.isActive) {
    return {
      name: quotationSender.name,
      email: quotationSender.email,
      signature: quotationSender.emailSignature ?? null,
    };
  }
  if (dealOwner !== null && dealOwner.isActive) {
    return {
      name: dealOwner.name,
      email: dealOwner.email,
      signature: dealOwner.emailSignature ?? null,
    };
  }
  return { name: company.name, email: company.email, signature: null };
}

const DONE_REASONS: ReadonlySet<AutoProformaReason> =
  new Set<AutoProformaReason>([
    'STAFF',
    'ALREADY_PAID',
    'ALREADY_SENT',
    'ZERO_TOTAL',
    'DEAL_CLOSED',
    'PAID_BEFORE_EMAIL',
  ]);

/** The job ends as DONE for these reasons and as NEEDS_ATTENTION for the rest (the table CHECK). */
export function endStatusOf(
  reason: AutoProformaReason,
): 'DONE' | 'NEEDS_ATTENTION' {
  return DONE_REASONS.has(reason) ? 'DONE' : 'NEEDS_ATTENTION';
}
