/**
 * What a client sees of a proforma (plan 20, 5.12). Pure: the service loads
 * the facts, this says which state they make. Customer words never mention the
 * deal, the owner or anything internal.
 */
import { PROFORMA_LINK_DAYS_AFTER_DUE } from '../../common/constants';
import { addLocalDays } from '../../common/company-time';
import type {
  PipelineStageType,
  ProformaStatus,
} from '../../generated/prisma/client';

export type PublicProformaStateName = 'OPEN' | 'CANCELLED' | 'CLOSED';

export type PublicProformaFacts = {
  /** The link was turned off or replaced. */
  linkRevoked: boolean;
  status: ProformaStatus;
  /** YYYY-MM-DD, company calendar. */
  dueOn: string;
  dealArchived: boolean;
  dealStageType: PipelineStageType;
  /** Money arrived or is being confirmed, from any place it can arrive. */
  paidOrConfirming: boolean;
};

export const MSG_LINK_INVALID = 'This link is not valid. Ask for a new one';

/** The link opens until this many days after the due date, the last day included. */
export function linkWindowOpen(dueOn: string, today: string): boolean {
  return today <= addLocalDays(dueOn, PROFORMA_LINK_DAYS_AFTER_DUE);
}

/** Null is a 404: a turned-off link, a draft (a send in progress or failed) or a window that is over. */
export function publicProformaState(
  facts: PublicProformaFacts,
  today: string,
): PublicProformaStateName | null {
  if (facts.linkRevoked || facts.status === 'DRAFT') return null;
  if (!linkWindowOpen(facts.dueOn, today)) return null;
  if (facts.status === 'CANCELLED') return 'CANCELLED';
  if (
    (facts.dealArchived || facts.dealStageType === 'LOST') &&
    !facts.paidOrConfirming
  ) {
    return 'CLOSED';
  }
  return 'OPEN';
}

export type PublicPaymentFacts = {
  /** The staff switch of the active link. */
  allowPayment: boolean;
  gatewayOff: boolean;
  amountOk: boolean;
  dealOpen: boolean;
};

/** `payment.state` of an open page when nothing was paid or is being confirmed. */
export function publicPaymentOffer(facts: PublicPaymentFacts): 'OFF' | 'READY' {
  return facts.allowPayment &&
    !facts.gatewayOff &&
    facts.amountOk &&
    facts.dealOpen
    ? 'READY'
    : 'OFF';
}
