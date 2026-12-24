import {
  HttpException,
  Injectable,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';
import { AccountsService } from '../accounts/accounts.service';
import { SEARCH_GROUP_MAX_LIMIT } from '../common/constants';
import { describeSafeError } from '../common/errors/describe-error';
import type { AuthUser } from '../common/types/auth-user';
import { ContactsService } from '../contacts/contacts.service';
import { DealsService } from '../deals/deals.service';
import { LeadsService } from '../leads/leads.service';
import { ProformasService } from '../proformas/proformas.service';
import { QuotationsService } from '../quotations/quotations.service';
import { rankCandidates } from './search-rank';
import {
  SEARCH_GROUP_ORDER,
  type SearchCandidate,
  type SearchGroup,
  type SearchKind,
  type SearchResult,
} from './search.types';

export const MSG_SEARCH_FAILED = 'Search failed. Try again.';

type Source = (
  user: AuthUser,
  q: string,
  take: number,
) => Promise<SearchCandidate[] | null>;

/**
 * Composes each module's own search (plan 27, Part A). No database access, no
 * writes, no events. Each module applies its own View check and scope, so a
 * hit is never a record the module's list would not show.
 */
@Injectable()
export class SearchService {
  private readonly logger = new Logger(SearchService.name);

  constructor(
    private readonly leads: LeadsService,
    private readonly accounts: AccountsService,
    private readonly contacts: ContactsService,
    private readonly deals: DealsService,
    private readonly quotations: QuotationsService,
    private readonly proformas: ProformasService,
  ) {}

  async search(
    user: AuthUser,
    input: { q: string; limit: number },
  ): Promise<SearchResult> {
    const started = Date.now();
    const q = input.q.trim();
    const take = Math.min(Math.max(input.limit, 1), SEARCH_GROUP_MAX_LIMIT);
    const sources: Record<SearchKind, Source> = {
      LEAD: (u, text, n) => this.leads.searchCandidates(u, text, n),
      CONTACT: (u, text, n) => this.contacts.searchCandidates(u, text, n),
      ACCOUNT: (u, text, n) => this.accounts.searchCandidates(u, text, n),
      DEAL: (u, text, n) => this.deals.searchCandidates(u, text, n),
      QUOTATION: (u, text, n) => this.quotations.searchCandidates(u, text, n),
      PROFORMA: (u, text, n) => this.proformas.searchCandidates(u, text, n),
    };
    try {
      const found = await Promise.all(
        SEARCH_GROUP_ORDER.map((kind) => sources[kind](user, q, take)),
      );
      const groups = buildGroups(q, take, found);
      const hits = groups.reduce((sum, group) => sum + group.items.length, 0);
      // Never the search text: it can be a name, an email or a phone number.
      this.logger.log(
        `[search:search] actor=${user.id} groups=${groups.length} hits=${hits} ms=${Date.now() - started}`,
      );
      return { q, groups };
    } catch (error) {
      if (error instanceof HttpException) throw error;
      this.logger.error(`[search:search] ${describeSafeError(error)}`);
      throw new InternalServerErrorException(MSG_SEARCH_FAILED);
    }
  }
}

/**
 * One group per module that answered, in the fixed order. A null answer (no
 * View) drops the group; a group with no hits stays with no items.
 */
export function buildGroups(
  q: string,
  take: number,
  found: (SearchCandidate[] | null)[],
): SearchGroup[] {
  const groups: SearchGroup[] = [];
  SEARCH_GROUP_ORDER.forEach((kind, index) => {
    const candidates = found[index];
    if (candidates === null || candidates === undefined) return;
    groups.push({ kind, ...rankCandidates(q, candidates, take) });
  });
  return groups;
}
