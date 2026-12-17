/**
 * Shared shapes for undoing a lead conversion (plan 11a). The wire types are
 * mirrored in client/src/types/index.ts. Facts are what each module reports
 * about its own record; `planUndo` (conversion/undo-plan.ts) decides from them.
 */
import type { LeadDetail } from '../leads/leads.types';

export type UndoKind = 'ACCOUNT' | 'CONTACT' | 'DEAL';

export const UNDO_KINDS: readonly UndoKind[] = ['DEAL', 'CONTACT', 'ACCOUNT'];

export type UndoReason =
  | 'NOT_CREATED'
  | 'HIDDEN'
  | 'NO_PERMISSION'
  | 'CLIENT'
  | 'OTHER_CONTACTS'
  | 'OTHER_DEALS'
  | 'OTHER_LEADS'
  | 'OTHER_COMPANIES'
  | 'OTHER_RECORDS';

/** A lead whose own deal is Won or Lost cannot be undone (plan 11a, section 10). */
export type UndoBlocked = 'WON' | 'LOST';

export type UndoItem = {
  kind: UndoKind;
  id: string | null;
  name: string | null;
  canDelete: boolean;
  reasons: UndoReason[];
  changed: boolean;
  archived: boolean;
  needs: UndoKind[];
};

export type UndoPreview = {
  convertedAt: string;
  blocked: UndoBlocked | null;
  items: UndoItem[];
};

export type UndoResult = {
  lead: LeadDetail;
  deleted: UndoKind[];
  kept: UndoKind[];
};

/** What the lead says about its conversion, passed to each module's `undoFacts`. */
export type UndoContext = {
  leadId: string;
  convertedAt: Date;
  accountId: string;
  contactId: string;
  dealId: string | null;
};

type UndoBaseFacts = {
  id: string;
  /** Module view permission and owner scope. */
  visible: boolean;
  /** Null unless visible. */
  name: string | null;
  archived: boolean;
  changed: boolean;
  /** Notes, files or later modules' records that did not come from this lead. */
  otherRecords: boolean;
};

export type AccountUndoFacts = UndoBaseFacts & {
  isProspect: boolean;
  otherContacts: boolean;
  otherDeals: boolean;
  otherLeads: boolean;
  childCompanies: boolean;
};

export type ContactUndoFacts = UndoBaseFacts & {
  accountId: string | null;
  otherDeals: boolean;
  otherLeads: boolean;
};

export type DealUndoFacts = UndoBaseFacts & {
  accountId: string;
  contactId: string | null;
  stage: 'OPEN' | 'WON' | 'LOST';
  otherLeads: boolean;
};

export const MSG_UNDO_GONE =
  'This conversion was already undone or changed. Refresh to see the lead.';
export const MSG_UNDO_BUSY =
  'These records are being changed right now. Try again.';
export const MSG_UNDO_LEAD_ARCHIVED =
  'Unarchive this lead before undoing its conversion';
export const MSG_UNDO_WON =
  "This lead's deal is won, so the conversion can't be undone.";
export const MSG_UNDO_LOST =
  "This lead's deal is lost, so the conversion can't be undone. Reopen the deal first.";

/** Where-fragment for notes and files that did not come from this lead. */
export function notFromLead(leadId: string): {
  OR: ({ leadId: null } | { leadId: { not: string } })[];
} {
  return { OR: [{ leadId: null }, { leadId: { not: leadId } }] };
}
