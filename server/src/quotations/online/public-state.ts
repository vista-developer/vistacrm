/**
 * What a client sees of a quotation (plan 19b, 5.3). Pure: the service loads
 * the facts, this says which state they make and with which customer words.
 * Customer words never mention the deal, the owner or anything internal.
 */
import { QUOTATION_LINK_DAYS_AFTER_ACCEPT } from '../../common/constants';
import type {
  PipelineStageType,
  QuotationStatus,
} from '../../generated/prisma/client';

export type PublicStateName =
  'EXPIRED' | 'REPLACED' | 'CLOSED' | 'ACCEPTED' | 'OPEN';

export type PublicFacts = {
  /** The link was turned off or replaced. */
  linkRevoked: boolean;
  status: QuotationStatus;
  /** YYYY-MM-DD, company calendar. */
  validUntil: string;
  decidedAt: Date | null;
  dealArchived: boolean;
  dealStageType: PipelineStageType;
  /** Another version of the same deal is ACCEPTED. */
  otherAccepted: boolean;
};

export const MSG_LINK_INVALID = 'This link is not valid. Ask for a new one';
export const MSG_ALREADY_ACCEPTED = 'This quotation is already accepted';
export const MSG_CANNOT_ACCEPT =
  'This quotation can no longer be accepted. Contact us';
export const MSG_NOT_ACCEPTED_YET = 'Accept the quotation first';
export const MSG_NOT_SIGNED_ONLINE = 'There is no signed copy to download';

const DAY_MS = 86_400_000;

/** Null is a 404: a turned-off link, or a draft (a send in progress or failed). */
export function publicState(
  facts: PublicFacts,
  today: string,
  now: Date,
): PublicStateName | null {
  if (facts.linkRevoked || facts.status === 'DRAFT') return null;
  if (facts.status === 'SUPERSEDED') return 'REPLACED';
  if (
    facts.status === 'EXPIRED' ||
    (facts.status === 'SENT' && facts.validUntil < today)
  ) {
    return 'EXPIRED';
  }
  if (facts.status === 'REJECTED') return 'CLOSED';
  if (facts.status === 'SENT') {
    return facts.dealArchived ||
      facts.dealStageType !== 'OPEN' ||
      facts.otherAccepted
      ? 'CLOSED'
      : 'OPEN';
  }
  // ACCEPTED
  if (
    facts.decidedAt !== null &&
    now.getTime() - facts.decidedAt.getTime() >
      QUOTATION_LINK_DAYS_AFTER_ACCEPT * DAY_MS
  ) {
    return 'CLOSED';
  }
  return 'ACCEPTED';
}
