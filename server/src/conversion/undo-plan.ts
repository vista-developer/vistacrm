import {
  UNDO_KINDS,
  type AccountUndoFacts,
  type ContactUndoFacts,
  type DealUndoFacts,
  type UndoBlocked,
  type UndoItem,
  type UndoKind,
  type UndoReason,
} from '../common/undo';

export type UndoPlanFacts = {
  /** Null when the lead has no deal. */
  deal: DealUndoFacts | null;
  contact: ContactUndoFacts;
  account: AccountUndoFacts;
  /** True only when the conversion created the record (the deal always was). */
  created: { account: boolean; contact: boolean };
  /** Delete permission of the actor on each record's module. */
  canDelete: Record<UndoKind, boolean>;
};

export type UndoWanted = Record<'account' | 'contact' | 'deal', boolean>;

export type UndoPlan = {
  blocked: UndoBlocked | null;
  /** Deal, contact, company; no deal item when there is none. Empty when blocked. */
  items: UndoItem[];
  /** In deletion order: deal, contact, company. */
  deleted: UndoKind[];
  /** Asked for, but not deleted. */
  kept: UndoKind[];
};

const WANTED_KEY = {
  ACCOUNT: 'account',
  CONTACT: 'contact',
  DEAL: 'deal',
} as const satisfies Record<UndoKind, keyof UndoWanted>;

type Candidate = {
  kind: UndoKind;
  facts: AccountUndoFacts | ContactUndoFacts | DealUndoFacts;
  reasons: UndoReason[];
  needs: UndoKind[];
};

function blockedBy(deal: DealUndoFacts | null): UndoBlocked | null {
  if (deal === null || deal.stage === 'OPEN') return null;
  return deal.stage;
}

/** Reasons that do not depend on the other records. */
function ownReasons(
  kind: UndoKind,
  facts: UndoPlanFacts,
  created: boolean,
): UndoReason[] {
  const reasons: UndoReason[] = [];
  if (!created) reasons.push('NOT_CREATED');
  if (!facts.canDelete[kind]) reasons.push('NO_PERMISSION');
  switch (kind) {
    case 'DEAL':
      if (facts.deal?.otherLeads) reasons.push('OTHER_LEADS');
      if (facts.deal?.otherRecords) reasons.push('OTHER_RECORDS');
      break;
    case 'CONTACT':
      if (facts.contact.otherDeals) reasons.push('OTHER_DEALS');
      if (facts.contact.otherLeads) reasons.push('OTHER_LEADS');
      if (facts.contact.otherRecords) reasons.push('OTHER_RECORDS');
      break;
    case 'ACCOUNT':
      if (!facts.account.isProspect) reasons.push('CLIENT');
      if (facts.account.otherContacts) reasons.push('OTHER_CONTACTS');
      if (facts.account.otherDeals) reasons.push('OTHER_DEALS');
      if (facts.account.otherLeads) reasons.push('OTHER_LEADS');
      if (facts.account.childCompanies) reasons.push('OTHER_COMPANIES');
      if (facts.account.otherRecords) reasons.push('OTHER_RECORDS');
      break;
    default: {
      const unreachable: never = kind;
      return unreachable;
    }
  }
  return reasons;
}

/** Records of this conversion that point at `kind`, so it can go only if they go. */
function needsOf(facts: UndoPlanFacts, kind: UndoKind): UndoKind[] {
  const out: UndoKind[] = [];
  switch (kind) {
    case 'DEAL':
      break;
    case 'CONTACT':
      if (facts.deal && facts.deal.contactId === facts.contact.id)
        out.push('DEAL');
      break;
    case 'ACCOUNT':
      if (facts.contact.accountId === facts.account.id) out.push('CONTACT');
      if (facts.deal && facts.deal.accountId === facts.account.id)
        out.push('DEAL');
      break;
    default: {
      const unreachable: never = kind;
      return unreachable;
    }
  }
  return out;
}

/**
 * Decides what an undo may delete. Pure: the same call serves the preview and
 * the POST, on facts read after the row locks. A record is deleted only when it
 * was asked for, this conversion created it, the actor can see and delete it,
 * nothing else uses it, and everything that needs it goes too. A lead whose
 * deal is Won or Lost is blocked outright.
 */
export function planUndo(facts: UndoPlanFacts, wanted: UndoWanted): UndoPlan {
  const blocked = blockedBy(facts.deal);
  if (blocked !== null) {
    return { blocked, items: [], deleted: [], kept: [] };
  }

  const candidates: Candidate[] = [];
  if (facts.deal) {
    candidates.push({
      kind: 'DEAL',
      facts: facts.deal,
      reasons: ownReasons('DEAL', facts, true),
      needs: needsOf(facts, 'DEAL'),
    });
  }
  candidates.push({
    kind: 'CONTACT',
    facts: facts.contact,
    reasons: ownReasons('CONTACT', facts, facts.created.contact),
    needs: needsOf(facts, 'CONTACT'),
  });
  candidates.push({
    kind: 'ACCOUNT',
    facts: facts.account,
    reasons: ownReasons('ACCOUNT', facts, facts.created.account),
    needs: needsOf(facts, 'ACCOUNT'),
  });

  // Candidates come in dependency order (deal, contact, company), so a record
  // that must stay is already known when the records that need it are judged.
  const stays = new Set<UndoKind>();
  const items: UndoItem[] = candidates.map((c) => {
    if (!c.facts.visible) {
      stays.add(c.kind);
      return {
        kind: c.kind,
        id: null,
        name: null,
        canDelete: false,
        reasons: ['HIDDEN'],
        changed: false,
        archived: false,
        needs: [],
      };
    }
    const reasons = [...c.reasons];
    if (reasons.length === 0) {
      // A record that must stay keeps what points at it.
      for (const need of c.needs) {
        if (!stays.has(need)) continue;
        const reason: UndoReason =
          need === 'CONTACT' ? 'OTHER_CONTACTS' : 'OTHER_DEALS';
        if (!reasons.includes(reason)) reasons.push(reason);
      }
    }
    const canDelete = reasons.length === 0;
    if (!canDelete) stays.add(c.kind);
    return {
      kind: c.kind,
      id: c.facts.id,
      name: c.facts.name,
      canDelete,
      reasons,
      changed: c.facts.changed,
      archived: c.facts.archived,
      needs: canDelete ? c.needs : [],
    };
  });

  const byKind = new Map(items.map((item) => [item.kind, item]));
  const deleted: UndoKind[] = [];
  // Deal, contact, company: every need comes earlier, so one pass settles it.
  for (const kind of UNDO_KINDS) {
    const item = byKind.get(kind);
    if (!item || !item.canDelete || !wanted[WANTED_KEY[kind]]) continue;
    if (item.needs.every((need) => deleted.includes(need))) deleted.push(kind);
  }
  const kept = UNDO_KINDS.filter(
    (kind) =>
      byKind.has(kind) && wanted[WANTED_KEY[kind]] && !deleted.includes(kind),
  );
  return { blocked: null, items, deleted, kept };
}
