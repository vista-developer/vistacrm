/**
 * The lifecycle rules of a quotation (plan 19, 5.4 and 4.3). Pure: the service
 * loads the facts, this module says what is allowed and with which words.
 */
import { ConflictException } from '@nestjs/common';
import { QUOTATION_SEND_LEASE_MS } from '../common/constants';
import type {
  PipelineStageType,
  QuotationDecisionChannel,
  QuotationStatus,
} from '../generated/prisma/client';

export const MSG_DEAL_CLOSED = 'This deal is closed';
export const MSG_DEAL_ARCHIVED = 'Unarchive the deal first';
export const MSG_FROZEN = "Sent quotations can't be changed. Revise it instead";
export const MSG_SENDING =
  'This quotation is being sent. Try again in a minute';
export const MSG_OTHER_ACCEPTED =
  'Another version of this quotation is accepted';
export const MSG_EXPIRED =
  'This quotation has expired. Revise it to send a new version';
export const MSG_LINK_STATE =
  'Only a sent or accepted quotation can have a link';
export const MSG_LINK_NO_HTML = 'Revise it to send an online link';
export const MSG_COPY_STATE = 'Add a signed copy to an accepted quotation';
export const MSG_COPY_ONLINE = 'The client signed this online';
export const MSG_NOT_SENT = 'Only a sent quotation can be accepted or rejected';
export const MSG_ACCEPTED_REVISE = "An accepted quotation can't be revised";
export const MSG_NOT_LATEST = 'Only the latest version can be revised';
export const MSG_ALREADY_HAS_QUOTATION =
  'This deal already has a quotation. Revise it instead';

export function msgHasDraft(version: number): string {
  return `This deal already has a draft (v${version})`;
}

/** The statuses a SENT version can move to (the trigger allows the same). */
const FROM_SENT: readonly QuotationStatus[] = [
  'ACCEPTED',
  'REJECTED',
  'EXPIRED',
  'SUPERSEDED',
];

/**
 * Status moves of an existing row. Revise creates a new row and is not a move
 * here. DRAFT only ever leaves through a send, and ACCEPTED, REJECTED,
 * EXPIRED and SUPERSEDED are end states.
 */
export function canMove(from: QuotationStatus, to: QuotationStatus): boolean {
  switch (from) {
    case 'DRAFT':
      return to === 'SENT';
    case 'SENT':
      return FROM_SENT.includes(to);
    case 'ACCEPTED':
    case 'REJECTED':
    case 'EXPIRED':
    case 'SUPERSEDED':
      return false;
    default: {
      const unreachable: never = from;
      return unreachable;
    }
  }
}

export type DealFacts = { archived: boolean; stageType: PipelineStageType };

export type QuotationFacts = {
  status: QuotationStatus;
  version: number;
  /** The highest version of the deal. */
  latestVersion: number;
  /** YYYY-MM-DD, company calendar. */
  validUntil: string;
  /** A send lease is active now. */
  sending: boolean;
  itemCount: number;
  deal: DealFacts;
  /** The version of the deal that is ACCEPTED, if any. */
  acceptedVersion: number | null;
  /** The version of the deal that is DRAFT, if any. */
  draftVersion: number | null;
  /** A stored document exists (versions sent before plan 19a have none). */
  hasHtml: boolean;
  decidedVia: QuotationDecisionChannel | null;
};

/** What the reader may do by permission, before the state of the quotation. */
export type QuotationPermissions = {
  create: boolean;
  edit: boolean;
  delete: boolean;
  send: boolean;
};

export type QuotationActions = {
  edit: boolean;
  /** Same rule as edit. */
  changeTemplate: boolean;
  delete: boolean;
  send: boolean;
  markSent: boolean;
  accept: boolean;
  reject: boolean;
  revise: boolean;
  download: boolean;
  /** Copy, replace or turn off the online link. */
  link: boolean;
  /** Upload the paper copy of an acceptance staff recorded. */
  addSignedCopy: boolean;
  /** Turn online payment on or off: a link exists and the gateway is on. */
  togglePayment: boolean;
};

/** What the online side adds to the actions. */
export type OnlineActionFacts = {
  gateway: 'OFF' | 'TEST' | 'LIVE';
  hasLink: boolean;
};

/** A lease set less than `QUOTATION_SEND_LEASE_MS` ago is still held. */
export function leaseActive(sendStartedAt: Date | null, now: Date): boolean {
  return (
    sendStartedAt !== null &&
    now.getTime() - sendStartedAt.getTime() < QUOTATION_SEND_LEASE_MS
  );
}

function dealOpen(deal: DealFacts): boolean {
  return deal.stageType === 'OPEN';
}

/** `actions` of the detail response; every route checks again. */
export function quotationActions(
  facts: QuotationFacts,
  can: QuotationPermissions,
  today: string,
  online: OnlineActionFacts = { gateway: 'OFF', hasLink: false },
): QuotationActions {
  const { status, deal } = facts;
  const writable = !deal.archived;
  const draft = status === 'DRAFT';
  const live = facts.validUntil >= today;
  const sendable =
    can.send &&
    writable &&
    dealOpen(deal) &&
    facts.acceptedVersion === null &&
    live &&
    facts.itemCount > 0 &&
    !facts.sending;
  const sent = status === 'SENT';
  const decidable = sent && can.edit && writable;
  const editable = draft && !facts.sending && writable && can.edit;
  const canLink =
    can.send &&
    writable &&
    (status === 'SENT' || status === 'ACCEPTED') &&
    facts.hasHtml;
  return {
    edit: editable,
    changeTemplate: editable,
    delete: draft && !facts.sending && writable && can.delete,
    send: sendable && (draft || sent),
    markSent: sendable && draft,
    accept:
      decidable && live && facts.acceptedVersion === null && dealOpen(deal),
    reject: decidable,
    revise:
      can.create &&
      writable &&
      dealOpen(deal) &&
      facts.version === facts.latestVersion &&
      (status === 'SENT' || status === 'REJECTED' || status === 'EXPIRED') &&
      facts.draftVersion === null &&
      facts.acceptedVersion === null,
    download: true,
    link: canLink,
    togglePayment: canLink && online.hasLink && online.gateway !== 'OFF',
    addSignedCopy:
      can.edit &&
      writable &&
      status === 'ACCEPTED' &&
      facts.decidedVia === 'STAFF',
  };
}

/** Edit and delete of a draft. */
export function assertCanEdit(facts: QuotationFacts): void {
  if (facts.deal.archived) throw new ConflictException(MSG_DEAL_ARCHIVED);
  if (facts.status !== 'DRAFT') throw new ConflictException(MSG_FROZEN);
  if (facts.sending) throw new ConflictException(MSG_SENDING);
}

/** Send, send again and mark as sent. */
export function assertCanSend(facts: QuotationFacts, today: string): void {
  if (facts.deal.archived) throw new ConflictException(MSG_DEAL_ARCHIVED);
  if (!dealOpen(facts.deal)) throw new ConflictException(MSG_DEAL_CLOSED);
  if (facts.status === 'EXPIRED') throw new ConflictException(MSG_EXPIRED);
  if (facts.status !== 'DRAFT' && facts.status !== 'SENT') {
    throw new ConflictException(MSG_FROZEN);
  }
  if (facts.sending) throw new ConflictException(MSG_SENDING);
  if (facts.acceptedVersion !== null) {
    throw new ConflictException(MSG_OTHER_ACCEPTED);
  }
  if (facts.validUntil < today) throw new ConflictException(MSG_EXPIRED);
}

/** Copy, replace or turn off a link. */
export function assertCanLink(facts: QuotationFacts): void {
  if (facts.deal.archived) throw new ConflictException(MSG_DEAL_ARCHIVED);
  if (facts.status !== 'SENT' && facts.status !== 'ACCEPTED') {
    throw new ConflictException(MSG_LINK_STATE);
  }
  if (!facts.hasHtml) throw new ConflictException(MSG_LINK_NO_HTML);
}

/** Add or replace the paper copy of an acceptance. */
export function assertCanAddSignedCopy(
  facts: Pick<QuotationFacts, 'status' | 'decidedVia'> & {
    deal: Pick<DealFacts, 'archived'>;
  },
): void {
  if (facts.deal.archived) throw new ConflictException(MSG_DEAL_ARCHIVED);
  if (facts.status !== 'ACCEPTED') throw new ConflictException(MSG_COPY_STATE);
  if (facts.decidedVia !== 'STAFF') {
    throw new ConflictException(MSG_COPY_ONLINE);
  }
}

/** Accept or reject. */
export function assertCanDecide(
  facts: QuotationFacts,
  to: 'ACCEPTED' | 'REJECTED',
  today: string,
): void {
  if (facts.deal.archived) throw new ConflictException(MSG_DEAL_ARCHIVED);
  if (facts.status !== 'SENT') throw new ConflictException(MSG_NOT_SENT);
  if (to === 'REJECTED') return;
  if (!dealOpen(facts.deal)) throw new ConflictException(MSG_DEAL_CLOSED);
  if (facts.acceptedVersion !== null) {
    throw new ConflictException(MSG_OTHER_ACCEPTED);
  }
  if (facts.validUntil < today) throw new ConflictException(MSG_EXPIRED);
}

export function assertCanRevise(facts: QuotationFacts): void {
  if (facts.status === 'ACCEPTED') {
    throw new ConflictException(MSG_ACCEPTED_REVISE);
  }
  if (facts.status === 'SUPERSEDED' || facts.version < facts.latestVersion) {
    throw new ConflictException(MSG_NOT_LATEST);
  }
  if (facts.deal.archived) throw new ConflictException(MSG_DEAL_ARCHIVED);
  if (!dealOpen(facts.deal)) throw new ConflictException(MSG_DEAL_CLOSED);
  if (facts.draftVersion !== null) {
    throw new ConflictException(msgHasDraft(facts.draftVersion));
  }
  if (facts.acceptedVersion !== null) {
    throw new ConflictException(MSG_OTHER_ACCEPTED);
  }
}

/** Create from a deal: the deal must be writable and have no version yet. */
export function assertCanCreate(
  deal: DealFacts,
  existingVersions: number,
): void {
  if (deal.archived) throw new ConflictException(MSG_DEAL_ARCHIVED);
  if (!dealOpen(deal)) throw new ConflictException(MSG_DEAL_CLOSED);
  if (existingVersions > 0) {
    throw new ConflictException(MSG_ALREADY_HAS_QUOTATION);
  }
}
