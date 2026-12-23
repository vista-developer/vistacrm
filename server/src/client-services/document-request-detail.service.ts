import { Injectable } from '@nestjs/common';
import { REMINDER_CLIENT_CONTACTS_MAX } from '../common/constants';
import type { AuthUser } from '../common/types/auth-user';
import { ContactsService } from '../contacts/contacts.service';
import { PrismaService } from '../prisma/prisma.service';
import { ReminderHistoryService } from '../reminders/reminder-history.service';
import { documentEmailRows, nextPlannedAt } from './document-email-rows';
import { DOCUMENT_REQUEST_SELECT } from './document-request-views';
import type {
  WorkDetailExtras,
  WorkRow,
  WorkViewContext,
} from './service-cycle-views';

/** Requests read for the list of emails: the newest ones are the ones that can still have emails. */
const REQUESTS_SHOWN = 10;

/**
 * What the work sheet adds about document requests (plan 25, 4.3): the
 * "Emails to the client" rows, the next planned reminder, and who would be
 * asked now. The caller has already proved the reader may see the work.
 */
@Injectable()
export class DocumentRequestDetailService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly history: ReminderHistoryService,
    private readonly contacts: ContactsService,
  ) {}

  async load(
    user: AuthUser,
    row: WorkRow,
    ctx: WorkViewContext,
  ): Promise<WorkDetailExtras> {
    const requests = await this.prisma.documentRequest.findMany({
      where: { companyId: user.companyId, serviceCycleId: row.id },
      orderBy: [{ requestedAt: 'desc' }, { id: 'asc' }],
      take: REQUESTS_SHOWN,
      select: DOCUMENT_REQUEST_SELECT,
    });
    const history = await this.history.forDocumentRequests(
      user.companyId,
      requests.map((request) => request.id),
    );
    const open = requests.find((request) => request.closedAt === null);
    return {
      clientEmails: documentEmailRows({
        requests,
        history,
        timeZone: ctx.timeZone,
      }),
      nextReminderAt:
        open === undefined ? null : nextPlannedAt(history, open.id, new Date()),
      askTo: ctx.canSend ? await this.askTo(user, row.accountId) : null,
    };
  }

  /** Who would be asked now. Names only of contacts the reader may see (plan Q13). */
  private async askTo(
    user: AuthUser,
    accountId: string,
  ): Promise<WorkDetailExtras['askTo']> {
    const found = await this.contacts.documentContactsOf(
      user.companyId,
      accountId,
      REMINDER_CLIENT_CONTACTS_MAX,
    );
    const names = await Promise.all(
      found.ids.map((id) => this.contacts.visibleName(user, id)),
    );
    return {
      count: found.ids.length,
      names: names.filter((name): name is string => name !== null),
      documentsContacts: found.marked,
    };
  }
}
