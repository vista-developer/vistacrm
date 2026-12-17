import {
  ConflictException,
  ForbiddenException,
  HttpException,
  Inject,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import { hasPermission } from '../common/authorization/has-permission';
import { DEFAULT_TX_OPTIONS } from '../common/constants';
import { hasCode, isDeadlock } from '../common/db-helpers';
import { describeError } from '../common/errors/describe-error';
import { FORBIDDEN_MESSAGE } from '../common/guards/permission.guard';
import type { AuthUser } from '../common/types/auth-user';
import type { RecordAccess } from '../common/types/record-access';
import { PermissionModule, Prisma } from '../generated/prisma/client';
import { LeadsService } from '../leads/leads.service';
import { PrismaService } from '../prisma/prisma.service';
import type { LeadNote, Paginated } from './activities.types';
import type { ListNotesDto, NoteBodyDto } from './dto/note-fields.dto';

const MSG_NOT_FOUND = 'Note not found';
const MSG_CHANGED =
  'This note was just changed by someone else. Reload and try again';
const MSG_LOAD_FAILED = 'Failed to load notes';
const MSG_SAVE_FAILED = 'Failed to save note';

const NOTE_SELECT = {
  id: true,
  body: true,
  authorId: true,
  createdAt: true,
  editedAt: true,
  author: { select: { id: true, name: true, isActive: true } },
} satisfies Prisma.ActivitySelect;

type NoteRow = Prisma.ActivityGetPayload<{ select: typeof NOTE_SELECT }>;

/**
 * Notes on leads. The lead is reached only through `RecordAccess`; this module
 * reads and writes the Activity table and nothing else. Note text never goes
 * into an audit row or a log.
 */
@Injectable()
export class ActivitiesService {
  private readonly logger = new Logger(ActivitiesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    @Inject(LeadsService) private readonly leads: RecordAccess,
  ) {}

  async linkLeadConversion(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    leadId: string,
    accountId: string,
    contactId: string,
  ): Promise<void> {
    await tx.activity.updateMany({
      where: { companyId: user.companyId, leadId },
      data: { accountId, contactId },
    });
  }

  /**
   * Undo of a conversion: clears only the links the conversion set. Notes are
   * never deleted. `leadId` stays, so the link check still holds.
   */
  async unlinkLeadConversion(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    leadId: string,
    accountId: string,
    contactId: string,
  ): Promise<void> {
    await tx.activity.updateMany({
      where: { companyId: user.companyId, leadId, accountId },
      data: { accountId: null },
    });
    await tx.activity.updateMany({
      where: { companyId: user.companyId, leadId, contactId },
      data: { contactId: null },
    });
  }

  async list(
    user: AuthUser,
    leadId: string,
    query: ListNotesDto,
  ): Promise<Paginated<LeadNote>> {
    try {
      const { readOnly } = await this.leads.assertCanView(user, leadId);
      const where: Prisma.ActivityWhereInput = {
        companyId: user.companyId,
        leadId,
        type: 'NOTE',
      };
      const [total, rows] = await Promise.all([
        this.prisma.activity.count({ where }),
        this.prisma.activity.findMany({
          where,
          orderBy: [{ occurredAt: 'desc' }, { id: 'asc' }],
          skip: (query.page - 1) * query.limit,
          take: query.limit,
          select: NOTE_SELECT,
        }),
      ]);
      return {
        items: rows.map((row) => this.toNote(user, row, readOnly)),
        total,
        page: query.page,
        limit: query.limit,
      };
    } catch (error) {
      throw this.fail('list', error, MSG_LOAD_FAILED);
    }
  }

  async add(
    user: AuthUser,
    leadId: string,
    dto: NoteBodyDto,
  ): Promise<LeadNote> {
    try {
      const note = await this.write(async (tx) => {
        await this.leads.lockForChange(tx, user, leadId);
        const row = await tx.activity.create({
          data: {
            companyId: user.companyId,
            type: 'NOTE',
            body: dto.body,
            authorId: user.id,
            leadId,
          },
          select: NOTE_SELECT,
        });
        return this.toNote(user, row, false);
      });
      this.logger.log(
        `[activities:add] actor=${user.id} lead=${leadId} note=${note.id}`,
      );
      return note;
    } catch (error) {
      throw this.fail('add', error, MSG_SAVE_FAILED);
    }
  }

  async edit(
    user: AuthUser,
    leadId: string,
    noteId: string,
    dto: NoteBodyDto,
  ): Promise<LeadNote> {
    try {
      const result = await this.write(async (tx) => {
        await this.leads.lockForChange(tx, user, leadId);
        const existing = await this.findNote(tx, user, leadId, noteId);
        if (existing.authorId !== user.id) {
          throw new ForbiddenException(FORBIDDEN_MESSAGE);
        }
        // An unchanged text writes nothing.
        if (existing.body === dto.body) {
          return { note: this.toNote(user, existing, false), changed: false };
        }
        const written = await tx.activity.updateMany({
          where: {
            id: noteId,
            companyId: user.companyId,
            leadId,
            type: 'NOTE',
            authorId: user.id,
          },
          data: { body: dto.body, editedAt: new Date(), updatedAt: new Date() },
        });
        if (written.count === 0) throw new NotFoundException(MSG_NOT_FOUND);
        await this.audit.record(tx, user, [
          {
            action: 'lead.note_edited',
            entityId: leadId,
            after: { noteId, authorId: user.id },
          },
        ]);
        const row = await this.findNote(tx, user, leadId, noteId);
        return { note: this.toNote(user, row, false), changed: true };
      });
      if (result.changed) {
        this.logger.log(
          `[activities:edit] actor=${user.id} lead=${leadId} note=${noteId}`,
        );
      }
      return result.note;
    } catch (error) {
      throw this.fail('edit', error, MSG_SAVE_FAILED);
    }
  }

  async remove(
    user: AuthUser,
    leadId: string,
    noteId: string,
  ): Promise<{ id: string }> {
    try {
      await this.write(async (tx) => {
        await this.leads.lockForChange(tx, user, leadId);
        const existing = await this.findNote(tx, user, leadId, noteId);
        if (
          existing.authorId !== user.id &&
          !hasPermission(user, PermissionModule.LEADS, 'delete')
        ) {
          throw new ForbiddenException(FORBIDDEN_MESSAGE);
        }
        const removed = await tx.activity.deleteMany({
          where: {
            id: noteId,
            companyId: user.companyId,
            leadId,
            type: 'NOTE',
          },
        });
        if (removed.count === 0) throw new NotFoundException(MSG_NOT_FOUND);
        await this.audit.record(tx, user, [
          {
            action: 'lead.note_deleted',
            entityId: leadId,
            before: { noteId, authorId: existing.authorId },
          },
        ]);
      });
      this.logger.log(
        `[activities:delete] actor=${user.id} lead=${leadId} note=${noteId}`,
      );
      return { id: noteId };
    } catch (error) {
      throw this.fail('delete', error, MSG_SAVE_FAILED);
    }
  }

  // --- helpers ---------------------------------------------------------------

  /** Filters on id, company, lead and type, so a note of another lead is a 404. */
  private async findNote(
    tx: Pick<Prisma.TransactionClient, 'activity'>,
    user: AuthUser,
    leadId: string,
    noteId: string,
  ): Promise<NoteRow> {
    const row = await tx.activity.findFirst({
      where: {
        id: noteId,
        companyId: user.companyId,
        leadId,
        type: 'NOTE',
      },
      select: NOTE_SELECT,
    });
    if (!row) throw new NotFoundException(MSG_NOT_FOUND);
    return row;
  }

  private toNote(user: AuthUser, row: NoteRow, readOnly: boolean): LeadNote {
    const own = row.authorId === user.id;
    const canChange =
      !readOnly &&
      hasPermission(user, PermissionModule.ACTIVITIES, 'edit') &&
      hasPermission(user, PermissionModule.LEADS, 'edit');
    return {
      id: row.id,
      body: row.body ?? '',
      author: row.author,
      createdAt: row.createdAt.toISOString(),
      editedAt: row.editedAt?.toISOString() ?? null,
      actions: {
        edit: canChange && own,
        delete:
          canChange &&
          (own || hasPermission(user, PermissionModule.LEADS, 'delete')),
      },
    };
  }

  /** One transaction; once more after a deadlock. */
  private async write<T>(
    operation: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    try {
      return await this.prisma.$transaction(operation, DEFAULT_TX_OPTIONS);
    } catch (error) {
      if (!isDeadlock(error)) throw error;
      return await this.prisma.$transaction(operation, DEFAULT_TX_OPTIONS);
    }
  }

  private fail(
    method: string,
    error: unknown,
    fallbackMessage: string,
  ): HttpException {
    if (error instanceof HttpException) return error;
    if (hasCode(error, 'P2003') || isDeadlock(error)) {
      return new ConflictException(MSG_CHANGED);
    }
    this.logger.error(`[activities:${method}] ${describeError(error)}`);
    return new InternalServerErrorException(fallbackMessage);
  }
}
