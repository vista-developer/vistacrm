import { Controller, Get, Query } from '@nestjs/common';
import { AuthenticatedOnly } from '../common/decorators/authenticated-only.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import type { AuthUser } from '../common/types/auth-user';
import { SearchQueryDto } from './dto/search-query.dto';
import { SearchService } from './search.service';
import type { SearchResult } from './search.types';

/**
 * Routing only. Any signed-in user may search; each group needs its module's
 * View and is left out without it (never a 403).
 */
@Controller('search')
export class SearchController {
  constructor(private readonly search: SearchService) {}

  @Get()
  @AuthenticatedOnly()
  get(
    @CurrentUser() user: AuthUser,
    @Query() query: SearchQueryDto,
  ): Promise<SearchResult> {
    return this.search.search(user, query);
  }
}
