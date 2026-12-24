import type {
  AccountStatus,
  LeadStatus,
  PipelineStageType,
  QuotationStatus,
} from '../../generated/prisma/client';
import type { ProformaState } from './proforma-state';

export type SearchKind =
  'LEAD' | 'ACCOUNT' | 'CONTACT' | 'DEAL' | 'QUOTATION' | 'PROFORMA';

/** One result line. Every field comes from data the module's list row shows. */
export type SearchHit =
  | {
      kind: 'LEAD';
      id: string;
      title: string;
      subtitle: string | null;
      detail: string | null;
      status: LeadStatus;
      archived: false;
    }
  | {
      kind: 'ACCOUNT';
      id: string;
      title: string;
      subtitle: string | null;
      detail: string | null;
      status: AccountStatus;
      archived: false;
    }
  | {
      kind: 'CONTACT';
      id: string;
      title: string;
      subtitle: string | null;
      detail: string | null;
      status: null;
      archived: false;
    }
  | {
      kind: 'DEAL';
      id: string;
      title: string;
      subtitle: string | null;
      detail: null;
      status: { name: string; type: PipelineStageType };
      archived: false;
    }
  | {
      kind: 'QUOTATION';
      id: string;
      title: string;
      subtitle: string;
      detail: null;
      status: QuotationStatus;
      archived: false;
    }
  | {
      kind: 'PROFORMA';
      id: string;
      title: string;
      subtitle: string;
      detail: null;
      status: ProformaState;
      archived: false;
    };

/** What a module hands the search: the hit plus what the ranking needs. */
export type SearchCandidate = {
  hit: SearchHit;
  /** The fields that were searched, lowercased. */
  matchText: string[];
  updatedAt: Date;
};

/** Both reads of a module merged by id; the prefix matches come first. */
export function mergeById<T extends { id: string }>(
  prefix: T[],
  clauses: T[],
): T[] {
  const seen = new Set<string>();
  const merged: T[] = [];
  for (const row of [...prefix, ...clauses]) {
    if (seen.has(row.id)) continue;
    seen.add(row.id);
    merged.push(row);
  }
  return merged;
}
