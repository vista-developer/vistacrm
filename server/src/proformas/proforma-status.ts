/**
 * What people see of a proforma and what they may do (plan 20, 5.7 and 5.8).
 * Pure: the service loads the facts. Nothing here is stored, so no timer is
 * needed and nothing can go stale.
 */
import { ConflictException } from '@nestjs/common';
import type {
  PipelineStageType,
  ProformaStatus,
} from '../generated/prisma/client';

export const PROFORMA_STATES = [
  'DRAFT',
  'DUE',
  'OVERDUE',
  'PROCESSING',
  'PAID',
  'CANCELLED',
] as const;
export type ProformaState = (typeof PROFORMA_STATES)[number];

export const MSG_DEAL_ARCHIVED = 'Unarchive the deal first';
export const MSG_DEAL_LOST = 'This deal is lost';
export const MSG_FROZEN =
  "Sent proformas can't be changed. Cancel it and make a new one";
export const MSG_SENDING = 'This proforma is being sent. Try again in a minute';
export const MSG_LINES_LOCKED =
  "The lines are the ones the client accepted and can't be changed";
export const MSG_CANCELLED = 'This proforma is cancelled';
export const MSG_PAID = 'This proforma is already paid';
export const MSG_CLEAR_PAID_FIRST = 'Clear the paid mark first';
export const MSG_CONFIRMING =
  'A payment is being confirmed. Try again in a few minutes';
export const MSG_PAST_DUE_DATE = 'Choose a due date from today';
export const MSG_ZERO_TOTAL = 'The total is zero';
export const MSG_NOT_SENT = 'Only a sent proforma can be marked as paid';
export const MSG_NOT_PAID_BY_HAND = 'This proforma is not marked as paid';
export const MSG_NOT_SENT_CANCEL = 'Only a sent proforma can be cancelled';

/** What the money says about a proforma, from every place it can arrive. */
export type MoneyFacts = {
  /** Marked paid by hand on this proforma. */
  paidByHand: boolean;
  /** A counting online payment of this proforma is PAID (Part B). */
  paidOnline: boolean;
  /** A counting online payment of this proforma is being confirmed (Part B). */
  processingOnline: boolean;
  /** The first payment arrived through the accepted quotation's own link. */
  quotationPaid: boolean;
  /** The quotation's payment is being confirmed. */
  quotationProcessing: boolean;
  /** The period this proforma bills is paid in full, by any payment (plan 22, 5.5). */
  paidOnPeriod?: boolean;
};

export type StateFacts = {
  status: ProformaStatus;
  /** YYYY-MM-DD, company calendar. */
  dueOn: string;
  money: MoneyFacts;
};

/** The state people see. Paid beats overdue, and cancelled beats all. */
export function proformaState(facts: StateFacts, today: string): ProformaState {
  switch (facts.status) {
    case 'CANCELLED':
      return 'CANCELLED';
    case 'DRAFT':
      return 'DRAFT';
    case 'SENT': {
      const { money } = facts;
      if (
        money.paidByHand ||
        money.paidOnline ||
        money.quotationPaid ||
        money.paidOnPeriod === true
      ) {
        return 'PAID';
      }
      if (money.processingOnline || money.quotationProcessing) {
        return 'PROCESSING';
      }
      return facts.dueOn < today ? 'OVERDUE' : 'DUE';
    }
    default: {
      const unreachable: never = facts.status;
      return unreachable;
    }
  }
}

export type DealFacts = { archived: boolean; stageType: PipelineStageType };

export type ProformaFacts = {
  status: ProformaStatus;
  state: ProformaState;
  /** A send lease is active now. */
  sending: boolean;
  /** The total is zero, so it cannot be sent. */
  zeroTotal: boolean;
  /** The proforma was marked paid by hand. */
  paidByHand: boolean;
  deal: DealFacts;
};

/** What the reader may do by permission, before the state of the proforma. */
export type ProformaPermissions = {
  edit: boolean;
  delete: boolean;
  send: boolean;
  /** BILLING create. */
  markPaid: boolean;
};

export type ProformaActions = {
  edit: boolean;
  delete: boolean;
  send: boolean;
  markSent: boolean;
  cancel: boolean;
  markPaid: boolean;
  clearPaid: boolean;
  download: boolean;
  /** Make, replace or turn off the online link. */
  link: boolean;
  togglePayment: boolean;
};

function dealSendable(deal: DealFacts): boolean {
  return !deal.archived && deal.stageType !== 'LOST';
}

/** `actions` of the detail response; every route checks again. */
export function proformaActions(
  facts: ProformaFacts,
  can: ProformaPermissions,
  online: { hasLink: boolean; gateway: 'OFF' | 'TEST' | 'LIVE' } = {
    hasLink: false,
    gateway: 'OFF',
  },
): ProformaActions {
  const { status, state, deal } = facts;
  const draft = status === 'DRAFT';
  const sent = status === 'SENT';
  const open = !deal.archived;
  const unpaid = state === 'DUE' || state === 'OVERDUE';
  const sendable =
    can.send &&
    dealSendable(deal) &&
    !facts.sending &&
    !facts.zeroTotal &&
    (draft || (sent && unpaid));
  return {
    edit: draft && !facts.sending && open && can.edit,
    delete: draft && !facts.sending && open && can.delete,
    send: sendable,
    markSent: sendable && draft,
    cancel: sent && unpaid && open && can.edit,
    markPaid: sent && unpaid && can.markPaid,
    clearPaid: sent && facts.paidByHand && can.markPaid,
    download: true,
    link: sent && open && can.send,
    togglePayment:
      sent && open && can.send && online.hasLink && online.gateway !== 'OFF',
  };
}

/** The deal must be writable (not archived) and, to send or create, not lost. */
export function assertDealSendable(deal: DealFacts): void {
  if (deal.archived) throw new ConflictException(MSG_DEAL_ARCHIVED);
  if (deal.stageType === 'LOST') throw new ConflictException(MSG_DEAL_LOST);
}

/** Edit, change the period and delete of a draft. */
export function assertCanEdit(facts: {
  status: ProformaStatus;
  sending: boolean;
  deal: DealFacts;
}): void {
  if (facts.deal.archived) throw new ConflictException(MSG_DEAL_ARCHIVED);
  if (facts.status !== 'DRAFT') throw new ConflictException(MSG_FROZEN);
  if (facts.sending) throw new ConflictException(MSG_SENDING);
}

/** Send, send again and mark as sent. `today` is the company day. */
export function assertCanSend(
  facts: ProformaFacts & { dueOn: string },
  today: string,
  firstSend: boolean,
): void {
  assertDealSendable(facts.deal);
  if (facts.status === 'CANCELLED') throw new ConflictException(MSG_CANCELLED);
  if (facts.sending) throw new ConflictException(MSG_SENDING);
  if (facts.state === 'PAID') throw new ConflictException(MSG_PAID);
  if (facts.state === 'PROCESSING') throw new ConflictException(MSG_CONFIRMING);
  if (firstSend && facts.dueOn < today) {
    throw new ConflictException(MSG_PAST_DUE_DATE);
  }
  if (facts.zeroTotal) throw new ConflictException(MSG_ZERO_TOTAL);
}

/** Cancel. Any deal that is not archived, a lost one included. */
export function assertCanCancel(facts: ProformaFacts): void {
  if (facts.deal.archived) throw new ConflictException(MSG_DEAL_ARCHIVED);
  if (facts.status === 'CANCELLED') throw new ConflictException(MSG_CANCELLED);
  if (facts.status !== 'SENT') {
    throw new ConflictException(MSG_NOT_SENT_CANCEL);
  }
  if (facts.paidByHand) throw new ConflictException(MSG_CLEAR_PAID_FIRST);
  if (facts.state === 'PAID') throw new ConflictException(MSG_PAID);
  if (facts.state === 'PROCESSING') throw new ConflictException(MSG_CONFIRMING);
}

/** Mark as paid by hand. Allowed on lost and archived deals: the money did arrive. */
export function assertCanMarkPaid(facts: ProformaFacts): void {
  if (facts.status === 'CANCELLED') throw new ConflictException(MSG_CANCELLED);
  if (facts.status !== 'SENT') throw new ConflictException(MSG_NOT_SENT);
  if (facts.state === 'PAID') throw new ConflictException(MSG_PAID);
  if (facts.state === 'PROCESSING') throw new ConflictException(MSG_CONFIRMING);
}

/** Take the paid mark back. Only a mark made by hand can be taken back. */
export function assertCanClearPaid(facts: ProformaFacts): void {
  if (!facts.paidByHand) {
    throw new ConflictException(MSG_NOT_PAID_BY_HAND);
  }
}
