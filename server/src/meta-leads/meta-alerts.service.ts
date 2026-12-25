import { Injectable, Logger } from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import { hasPermission } from '../common/authorization/has-permission';
import { DEFAULT_TX_OPTIONS, META_ADMIN_NOTICE_MAX } from '../common/constants';
import { describeSafeError } from '../common/errors/describe-error';
import {
  PermissionModule,
  type MetaProblem,
  type Prisma,
} from '../generated/prisma/client';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { UsersService } from '../users/users.service';

const ATTENTION_LINK = '/settings/integrations/meta';

/** Plain words per problem (plan 28, 6.3). */
export function problemWords(problem: MetaProblem): string {
  switch (problem) {
    case 'TOKEN_INVALID':
      return 'Facebook stopped accepting the connection, for example after a password change. Reconnect to keep receiving leads. Leads that arrive meanwhile are kept and added after you reconnect.';
    case 'PERMISSIONS_MISSING':
      return 'Facebook did not give the app all the permissions it needs. Reconnect and allow them all.';
    case 'APP_REMOVED':
      return 'The app was removed from the Facebook account. Connect again to keep receiving leads.';
    case 'LEADS_ACCESS_DENIED':
      return 'The Page does not let this app read its leads. Allow it in the Page’s leads access settings, then reconnect.';
    case 'DATA_ACCESS_EXPIRED':
      return 'Facebook access has expired. Reconnect to keep receiving leads.';
    default: {
      const unreachable: never = problem;
      return unreachable;
    }
  }
}

function dayOf(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/**
 * What every part of the integration shares: a connection that needs
 * reconnecting, and in-app notices to the people who manage the integration
 * (plan 28, 5.12). Notices never fail the work they belong to.
 */
@Injectable()
export class MetaAlertsService {
  private readonly logger = new Logger(MetaAlertsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly users: UsersService,
    private readonly notifications: NotificationsService,
  ) {}

  /**
   * One notice to each person who may configure the integration. `dedupeKey`
   * keeps it to one per period. Best effort: errors are logged by code.
   */
  async notifyAdmins(
    companyId: string,
    notice: { title: string; body: string; dedupeKey: string },
  ): Promise<void> {
    try {
      const ids = await this.users.moduleConfigurerIds(
        companyId,
        PermissionModule.INTEGRATIONS,
        META_ADMIN_NOTICE_MAX,
      );
      for (const id of ids) {
        const person = await this.users.recipientFor(companyId, id);
        if (
          person === null ||
          !person.isActive ||
          !hasPermission(
            person.access,
            PermissionModule.INTEGRATIONS,
            'configure',
          )
        ) {
          continue;
        }
        await this.notifications.create({
          companyId,
          userId: person.id,
          kind: 'INTEGRATION_ATTENTION',
          title: notice.title,
          body: notice.body,
          link: ATTENTION_LINK,
          dedupeKey: notice.dedupeKey,
        });
      }
    } catch (error) {
      this.logger.error(`[meta:notifyAdmins] ${describeSafeError(error)}`);
    }
  }

  /**
   * A token stopped working: the connection waits for a reconnect, its settings
   * and queued leads are kept. Only a CONNECTED connection moves, so a repeat is
   * harmless. One audit row (no person) and one notice per problem per day.
   */
  async markNeedsReconnect(
    connection: { id: string; companyId: string },
    problem: MetaProblem,
    missingPermissions: string[] = [],
  ): Promise<void> {
    try {
      const moved = await this.prisma.$transaction(
        async (tx: Prisma.TransactionClient) => {
          const result = await tx.metaConnection.updateMany({
            where: { id: connection.id, status: 'CONNECTED' },
            data: {
              status: 'NEEDS_RECONNECT',
              problem,
              problemAt: new Date(),
              missingPermissions: missingPermissions.slice(0, 10),
            },
          });
          if (result.count === 0) return false;
          await this.audit.record(
            tx,
            { companyId: connection.companyId, id: null },
            [
              {
                action: 'metaconnection.needs_reconnect',
                entityId: connection.id,
                after: { problem },
              },
            ],
          );
          return true;
        },
        DEFAULT_TX_OPTIONS,
      );
      this.logger.warn(
        `[meta:needsReconnect] connection=${connection.id} problem=${problem} changed=${String(moved)}`,
      );
      await this.notifyAdmins(connection.companyId, {
        title: 'Facebook needs to be reconnected',
        body: problemWords(problem),
        dedupeKey: `meta:${connection.id}:${problem}:${dayOf(new Date())}`,
      });
    } catch (error) {
      this.logger.error(
        `[meta:needsReconnect] connection=${connection.id} ${describeSafeError(error)}`,
      );
    }
  }
}
