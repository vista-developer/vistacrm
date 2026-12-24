import { Controller, Get, Query } from '@nestjs/common';
import { AuthenticatedOnly } from '../common/decorators/authenticated-only.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import type { AuthUser } from '../common/types/auth-user';
import { DashboardService } from './dashboard.service';
import { DashboardFunnelDto } from './dto/dashboard-funnel.dto';
import { DashboardRankDto } from './dto/dashboard-rank.dto';
import { DashboardRangeDto } from './dto/dashboard-range.dto';
import type {
  Dashboard,
  DashboardFollowUpsByOwner,
  DashboardFunnel,
  DashboardLeadSources,
  DashboardLeadsByOwner,
  DashboardMoney,
  DashboardTopClients,
  DashboardTopStaff,
} from './dashboard.types';

/**
 * Routing only. Any signed-in user may open it; each section checks its own
 * module's View and is `null` without it (never a 403).
 */
@Controller('dashboard')
export class DashboardController {
  constructor(private readonly dashboard: DashboardService) {}

  @Get()
  @AuthenticatedOnly()
  get(@CurrentUser() user: AuthUser): Promise<Dashboard> {
    return this.dashboard.get(user);
  }

  // Declared with the other static paths; loaded only while the Money tab is shown.
  @Get('money')
  @AuthenticatedOnly()
  money(@CurrentUser() user: AuthUser): Promise<DashboardMoney | null> {
    return this.dashboard.money(user);
  }

  // Loaded only while the Leads tab is shown.
  @Get('leads')
  @AuthenticatedOnly()
  leads(
    @CurrentUser() user: AuthUser,
    @Query() query: DashboardFunnelDto,
  ): Promise<DashboardFunnel | null> {
    return this.dashboard.leadFunnel(user, query.period);
  }

  // Team and Company readers only; Own reach gets null.
  @Get('leads-by-owner')
  @AuthenticatedOnly()
  leadsByOwner(
    @CurrentUser() user: AuthUser,
    @Query() query: DashboardRangeDto,
  ): Promise<DashboardLeadsByOwner | null> {
    return this.dashboard.leadsByOwner(user, query);
  }

  // Where leads came from; the same periods as the funnel.
  @Get('lead-sources')
  @AuthenticatedOnly()
  leadSources(
    @CurrentUser() user: AuthUser,
    @Query() query: DashboardFunnelDto,
  ): Promise<DashboardLeadSources | null> {
    return this.dashboard.leadSources(user, query.period);
  }

  // Team and Company readers only; Own reach gets null.
  @Get('follow-ups-by-owner')
  @AuthenticatedOnly()
  followUpsByOwner(
    @CurrentUser() user: AuthUser,
    @Query() query: DashboardRangeDto,
  ): Promise<DashboardFollowUpsByOwner | null> {
    return this.dashboard.followUpsByOwner(user, query);
  }

  @Get('top-clients')
  @AuthenticatedOnly()
  topClients(
    @CurrentUser() user: AuthUser,
    @Query() query: DashboardRankDto,
  ): Promise<DashboardTopClients | null> {
    return this.dashboard.topClients(user, query.period);
  }

  @Get('top-staff')
  @AuthenticatedOnly()
  topStaff(
    @CurrentUser() user: AuthUser,
    @Query() query: DashboardRankDto,
  ): Promise<DashboardTopStaff | null> {
    return this.dashboard.topStaff(user, query.period);
  }
}
