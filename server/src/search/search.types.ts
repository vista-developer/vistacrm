import type { SearchHit, SearchKind } from '../common/types/search';

export type {
  SearchCandidate,
  SearchHit,
  SearchKind,
} from '../common/types/search';

export type SearchGroup = {
  kind: SearchKind;
  items: SearchHit[];
  more: boolean;
};
export type SearchResult = { q: string; groups: SearchGroup[] };

/** Fixed order of the groups (plan 27, 4.A). */
export const SEARCH_GROUP_ORDER: readonly SearchKind[] = [
  'LEAD',
  'CONTACT',
  'ACCOUNT',
  'DEAL',
  'QUOTATION',
  'PROFORMA',
];
