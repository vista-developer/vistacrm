import {
  ConflictException,
  ForbiddenException,
  HttpException,
  Inject,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
  PayloadTooLargeException,
  type OnModuleInit,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { AccountsService } from '../accounts/accounts.service';
import { AuditService } from '../audit/audit.service';
import type {
  AuditEntry,
  FileAuditPayload,
  FileRecordPrefix,
} from '../audit/audit.types';
import { hasPermission } from '../common/authorization/has-permission';
import {
  timelineWhere,
  type TimelineScopes,
} from '../common/authorization/record-links';
import {
  ATTACHMENT_MAX_BYTES,
  ATTACHMENTS_PER_RECORD_MAX,
  DEFAULT_TX_OPTIONS,
} from '../common/constants';
import { hasCode, isDeadlock } from '../common/db-helpers';
import {
  describeError,
  describeStorageError,
} from '../common/errors/describe-error';
import { fieldError } from '../common/errors/field-error';
import { FORBIDDEN_MESSAGE } from '../common/guards/permission.guard';
import type { AuthUser } from '../common/types/auth-user';
import type { RecordAccess } from '../common/types/record-access';
import { ServiceCycleFilesAccess } from '../client-services/service-cycle-files-access';
import { ContactsService } from '../contacts/contacts.service';
import { DealsService } from '../deals/deals.service';
import { Prisma } from '../generated/prisma/client';
import { LeadsService } from '../leads/leads.service';
import { PrismaService } from '../prisma/prisma.service';
import { FileCleanupService } from '../storage/file-cleanup.service';
import { settleFailedUpload as settleUpload } from '../storage/settle-upload';
import { StoredContentRegistry } from '../storage/stored-content.registry';
import {
  STORAGE_PROVIDER,
  StorageFileMissingError,
  type OpenedFile,
  type StorageProvider,
} from '../storage/storage.types';
import {
  fileHomeOf,
  fileModuleOf,
  ownFileWhere,
  SERVICE_CYCLES_HOME,
  type AttachmentEntity,
  type FileHome,
} from './attachment-homes';
import {
  attachmentActions,
  mayDeleteFile,
  mayRename,
} from './attachment-access';
import type {
  FileDownload,
  Paginated,
  RecordFile,
  UploadedFileData,
} from './attachments.types';
import type { ListFilesDto, RenameFileDto } from './dto/file-fields.dto';
import {
  cleanFileName,
  contentDisposition,
  detectFileType,
  extensionOfKey,
  fileKindOf,
  isPreviewableType,
  MSG_FILE_TYPE,
  renamedFileName,
} from './file-type';

const MSG_NOT_FOUND = 'File not found';
const MSG_GONE = 'This file is no longer available';
const MSG_NO_FILE = 'Choose a file';
const MSG_NO_NAME = 'Enter a file name';
const MSG_LIMIT = `A record can have up to ${ATTACHMENTS_PER_RECORD_MAX} files`;
const MSG_NOT_SAVED = 'The file could not be saved. Try again';
const MSG_CHANGED =
  'This record was just changed by someone else. Reload and try again';
const MSG_LOAD_FAILED = 'Failed to load files';
const MSG_SAVE_FAILED = 'Failed to save file';

/** The two calls the files module needs of any home. */
type FileHomeAccess = Pick<RecordAccess, 'assertCanView' | 'lockForChange'>;

const ATTACHMENT_SELECT = {
  id: true,
  fileName: true,
  contentType: true,
  byteSize: true,
  uploadedById: true,
  createdAt: true,
  leadId: true,
  accountId: true,
  contactId: true,
  dealId: true,
  serviceCycleId: true,
  uploadedBy: { select: { id: true, name: true, isActive: true } },
  lead: { select: { name: true, archivedAt: true, status: true } },
  account: { select: { name: true, archivedAt: true } },
  contact: {
    select: { firstName: true, lastName: true, archivedAt: true },
  },
  deal: { select: { title: true, archivedAt: true } },
  // The service's name only: the work's client is not named here.
  serviceCycle: { select: { service: { select: { name: true } } } },
} satisfies Prisma.AttachmentSelect;

type AttachmentRow = Prisma.AttachmentGetPayload<{
  select: typeof ATTACHMENT_SELECT;
}>;

/** The link column a file of this home carries. One link, never more. */
function linkData(
  home: FileHome,
): Pick<
  Prisma.AttachmentUncheckedCreateInput,
  'leadId' | 'accountId' | 'contactId' | 'dealId' | 'serviceCycleId'
> {
  switch (home.entity) {
    case 'LEADS':
      return { leadId: home.id };
    case 'ACCOUNTS':
      return { accountId: home.id };
    case 'CONTACTS':
      return { contactId: home.id };
    case 'DEALS':
      return { dealId: home.id };
    case SERVICE_CYCLES_HOME:
      return { serviceCycleId: home.id };
    default: {
      const unreachable: never = home.entity;
      return unreachable;
    }
  }
}

function folderOf(entity: AttachmentEntity): string {
  switch (entity) {
    case 'LEADS':
      return 'leads';
    case 'ACCOUNTS':
      return 'accounts';
    case 'CONTACTS':
      return 'contacts';
    case 'DEALS':
      return 'deals';
    case SERVICE_CYCLES_HOME:
      return 'service-cycles';
    default: {
      const unreachable: never = entity;
      return unreachable;
    }
  }
}

function prefixOf(entity: AttachmentEntity): FileRecordPrefix {
  switch (entity) {
    case 'LEADS':
      return 'lead';
    case 'ACCOUNTS':
      return 'account';
    case 'CONTACTS':
      return 'contact';
    case 'DEALS':
      return 'deal';
    case SERVICE_CYCLES_HOME:
      return 'servicecycle';
    default: {
      const unreachable: never = entity;
      return unreachable;
    }
  }
}

/** Ids and the kind only: never a file name or a storage key. */
function fileEntry(
  entity: AttachmentEntity,
  verb: 'added' | 'renamed' | 'opened',
  entityId: string,
  after: FileAuditPayload,
): AuditEntry {
  const action = `${prefixOf(entity)}.file_${verb}` as const;
  return { action, entityId, after };
}

function fileDeletedEntry(
  entity: AttachmentEntity,
  entityId: string,
  before: FileAuditPayload & { uploadedById: string },
): AuditEntry {
  const action = `${prefixOf(entity)}.file_deleted` as const;
  return { action, entityId, before };
}

/**
 * Database errors by name and code; every other error (storage errors quote
 * the path, and so the key) by name and code only. Never a message.
 */
function describeSafe(error: unknown): string {
  return error instanceof Error && error.name.startsWith('PrismaClient')
    ? describeError(error)
    : describeStorageError(error);
}

function fullName(firstName: string, lastName: string | null): string {
  return lastName ? `${firstName} ${lastName}` : firstName;
}

/**
 * Files on leads, companies, contacts, deals and, from plan 24 Part B, service
 * work (plan 16). Each record is
 * reached only through its module (`RecordAccess`, `viewWhere`, and
 * `ServiceCycleFilesAccess` for work); this
 * service reads and writes the Attachment table and nothing else. Storage is
 * never touched while a record row is locked, and no file name or storage key
 * enters an audit row, a log or an error.
 */
@Injectable()
export class AttachmentsService implements OnModuleInit {
  private readonly logger = new Logger(AttachmentsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly cleanup: FileCleanupService,
    @Inject(LeadsService) private readonly leads: LeadsService,
    @Inject(AccountsService) private readonly accounts: AccountsService,
    @Inject(ContactsService) private readonly contacts: ContactsService,
    @Inject(DealsService) private readonly deals: DealsService,
    private readonly work: ServiceCycleFilesAccess,
    @Inject(STORAGE_PROVIDER) private readonly storage: StorageProvider,
    private readonly stored: StoredContentRegistry,
  ) {}

  /** The clean-up job keeps any content a file row still uses (plan 19, 5.1). */
  onModuleInit(): void {
    this.stored.register({
      key: 'attachments',
      isUsed: async (storageKey) =>
        (await this.prisma.attachment.findFirst({
          where: { storageKey },
          select: { id: true },
        })) !== null,
    });
  }

  // --- conversion (called by ConversionService inside its transaction) --------

  /**
   * The lead's files get the new company and contact as extra links. They stay
   * homed on the lead, and the links never grant visibility (5.3).
   */
  async linkLeadConversion(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    leadId: string,
    accountId: string,
    contactId: string,
  ): Promise<void> {
    await tx.attachment.updateMany({
      where: { companyId: user.companyId, leadId },
      data: { accountId, contactId },
    });
  }

  /** As the activities' version: files are never deleted and storage is not touched. */
  async unlinkLeadConversion(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    leadId: string,
    accountId: string,
    contactId: string,
  ): Promise<void> {
    await tx.attachment.updateMany({
      where: { companyId: user.companyId, leadId, accountId },
      data: { accountId: null },
    });
    await tx.attachment.updateMany({
      where: { companyId: user.companyId, leadId, contactId },
      data: { contactId: null },
    });
  }

  // --- reads -------------------------------------------------------------------

  /** The record's own files and those the timeline rule gathers (5.3). */
  async list(
    user: AuthUser,
    entity: AttachmentEntity,
    recordId: string,
    query: ListFilesDto,
  ): Promise<Paginated<RecordFile>> {
    const id = recordId.toLowerCase();
    try {
      await this.access(entity).assertCanView(user, id);
      const where: Prisma.AttachmentWhereInput = {
        AND: [
          { companyId: user.companyId },
          entity === SERVICE_CYCLES_HOME
            ? ownFileWhere(entity, id)
            : timelineWhere(entity, id, this.scopes(user)),
        ],
      };
      const total = await this.prisma.attachment.count({ where });
      const skip = (query.page - 1) * query.limit;
      const rows =
        skip >= total
          ? []
          : await this.prisma.attachment.findMany({
              where,
              orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
              skip,
              take: query.limit,
              select: ATTACHMENT_SELECT,
            });
      const items: RecordFile[] = [];
      for (const row of rows) {
        const file = this.toRecordFile(user, row);
        if (file !== null) items.push(file);
      }
      return { items, total, page: query.page, limit: query.limit };
    } catch (error) {
      throw this.fail('list', error, MSG_LOAD_FAILED);
    }
  }

  /**
   * Allowed on archived and converted records: only the view permission and
   * scope count. The content is opened before anything is written or sent, so
   * a missing file is a clean 404; `file_opened` is written before the first
   * byte, and a file whose opening cannot be recorded is not sent.
   */
  async download(
    user: AuthUser,
    entity: AttachmentEntity,
    recordId: string,
    fileId: string,
  ): Promise<FileDownload> {
    const id = recordId.toLowerCase();
    // A holder, so the catch below sees what the try opened.
    const held: { opened: OpenedFile | null } = { opened: null };
    try {
      await this.access(entity).assertCanView(user, id);
      const row = await this.prisma.attachment.findFirst({
        where: {
          id: fileId.toLowerCase(),
          companyId: user.companyId,
          ...ownFileWhere(entity, id),
        },
        select: {
          id: true,
          fileName: true,
          contentType: true,
          storageKey: true,
        },
      });
      if (!row) throw new NotFoundException(MSG_NOT_FOUND);
      try {
        held.opened = await this.storage.open(row.storageKey);
      } catch (error) {
        if (error instanceof StorageFileMissingError) {
          this.logger.error(
            `[attachments:download] row without file attachment=${row.id}`,
          );
          throw new NotFoundException(MSG_GONE);
        }
        throw error;
      }
      const opened = held.opened;
      await this.audit.record(this.prisma, user, [
        fileEntry(entity, 'opened', id, {
          attachmentId: row.id,
          kind: fileKindOf(row.contentType),
        }),
      ]);
      return {
        stream: opened.stream,
        contentType: row.contentType,
        size: opened.size,
        disposition: contentDisposition(
          row.fileName,
          isPreviewableType(row.contentType),
        ),
      };
    } catch (error) {
      held.opened?.stream.destroy();
      throw this.fail('download', error, MSG_LOAD_FAILED);
    }
  }

  // --- writes ------------------------------------------------------------------

  async upload(
    user: AuthUser,
    entity: AttachmentEntity,
    recordId: string,
    file: UploadedFileData | undefined,
  ): Promise<RecordFile> {
    const id = recordId.toLowerCase();
    const home: FileHome = { entity, id };
    const attachmentId = randomUUID();
    // Set once the clean-up row exists: from then on a failure must settle it.
    let reserved: string | null = null;
    try {
      // 1. Everything that can be refused is refused before anything is stored.
      const { readOnly } = await this.access(entity).assertCanView(user, id);
      if (!hasPermission(user, fileModuleOf(entity), 'edit')) {
        throw new ForbiddenException(FORBIDDEN_MESSAGE);
      }
      if (readOnly) await this.refuseReadOnly(user, entity, id);
      if (file === undefined || file.buffer.length === 0) {
        throw fieldError('file', MSG_NO_FILE);
      }
      if (file.buffer.length > ATTACHMENT_MAX_BYTES) {
        throw new PayloadTooLargeException('File too large');
      }
      const detected = detectFileType(file.originalname, file.buffer);
      if (detected === null) throw fieldError('file', MSG_FILE_TYPE);
      const fileName = cleanFileName(file.originalname, detected.ext);
      if ((await this.countFiles(user, home)) >= ATTACHMENTS_PER_RECORD_MAX) {
        throw new ConflictException(MSG_LIMIT);
      }

      // 2. The database knows the content may go, until the row is saved.
      const storageKey = `attachments/${user.companyId}/${folderOf(entity)}/${id}/${randomUUID()}.${detected.ext}`;
      await this.cleanup.expect(storageKey);
      reserved = storageKey;

      // 3. Save the content. No transaction is open.
      try {
        await this.storage.save(storageKey, file.buffer, detected.contentType);
      } catch (error) {
        this.logger.error(
          `[attachments:upload] storage write failed record=${id}: ${describeStorageError(error)}`,
        );
        throw new InternalServerErrorException(MSG_NOT_SAVED);
      }

      // 4. One transaction. Lock order: home record, Attachment, FileCleanup, audit.
      const row = await this.write(async (tx) => {
        await this.access(entity).lockForChange(tx, user, id);
        const count = await tx.attachment.count({
          where: { companyId: user.companyId, ...ownFileWhere(entity, id) },
        });
        if (count >= ATTACHMENTS_PER_RECORD_MAX) {
          throw new ConflictException(MSG_LIMIT);
        }
        const created = await tx.attachment.create({
          data: {
            id: attachmentId,
            companyId: user.companyId,
            storageKey,
            fileName,
            contentType: detected.contentType,
            byteSize: file.buffer.length,
            uploadedById: user.id,
            ...linkData(home),
          },
          select: ATTACHMENT_SELECT,
        });
        if (!(await this.cleanup.settleWithin(tx, storageKey))) {
          // The job took it during a very slow upload: the content may be gone.
          throw new InternalServerErrorException(MSG_NOT_SAVED);
        }
        await this.audit.record(tx, user, [
          fileEntry(entity, 'added', id, {
            attachmentId,
            kind: fileKindOf(detected.contentType),
          }),
        ]);
        return created;
      });
      this.logger.log(
        `[attachments:upload] actor=${user.id} entity=${entity} record=${id} attachment=${attachmentId}`,
      );
      const saved = this.toRecordFile(user, row);
      if (saved === null) throw new InternalServerErrorException(MSG_NOT_SAVED);
      return saved;
    } catch (error) {
      if (reserved !== null) {
        const survivor = await this.settleFailedUpload(
          user,
          attachmentId,
          reserved,
        );
        if (survivor !== null) return survivor;
      }
      throw this.fail('upload', error, MSG_SAVE_FAILED);
    }
  }

  async rename(
    user: AuthUser,
    entity: AttachmentEntity,
    recordId: string,
    fileId: string,
    dto: RenameFileDto,
  ): Promise<RecordFile> {
    const id = recordId.toLowerCase();
    const attachmentId = fileId.toLowerCase();
    try {
      const row = await this.write(async (tx) => {
        await this.access(entity).lockForChange(tx, user, id);
        const existing = await tx.attachment.findFirst({
          where: {
            id: attachmentId,
            companyId: user.companyId,
            ...ownFileWhere(entity, id),
          },
          select: { ...ATTACHMENT_SELECT, storageKey: true },
        });
        if (!existing) throw new NotFoundException(MSG_NOT_FOUND);
        if (!mayRename(user, entity, existing.uploadedById)) {
          throw new ForbiddenException(FORBIDDEN_MESSAGE);
        }
        const ext = extensionOfKey(existing.storageKey);
        const fileName = renamedFileName(dto.fileName, ext);
        if (fileName === null) throw fieldError('fileName', MSG_NO_NAME);
        // The same name in the stored form (`Scan.PDF` gives `Scan.pdf`) is no
        // change.
        if (fileName === renamedFileName(existing.fileName, ext)) {
          return existing;
        }
        const written = await tx.attachment.updateMany({
          where: {
            id: attachmentId,
            companyId: user.companyId,
            ...ownFileWhere(entity, id),
          },
          data: { fileName },
        });
        if (written.count === 0) throw new NotFoundException(MSG_NOT_FOUND);
        await this.audit.record(tx, user, [
          fileEntry(entity, 'renamed', id, {
            attachmentId,
            kind: fileKindOf(existing.contentType),
          }),
        ]);
        return { ...existing, fileName };
      });
      this.logger.log(
        `[attachments:rename] actor=${user.id} entity=${entity} record=${id} attachment=${attachmentId}`,
      );
      const renamed = this.toRecordFile(user, row);
      if (renamed === null) throw new NotFoundException(MSG_NOT_FOUND);
      return renamed;
    } catch (error) {
      throw this.fail('rename', error, MSG_SAVE_FAILED);
    }
  }

  /**
   * Needs Delete on the home's module, and Edit through `lockForChange`. The
   * row, its clean-up row and the audit row commit together; the content is
   * removed after the commit and, if that fails, by the job.
   */
  async remove(
    user: AuthUser,
    entity: AttachmentEntity,
    recordId: string,
    fileId: string,
  ): Promise<{ id: string }> {
    const id = recordId.toLowerCase();
    const attachmentId = fileId.toLowerCase();
    try {
      if (!mayDeleteFile(user, entity)) {
        throw new ForbiddenException(FORBIDDEN_MESSAGE);
      }
      const storageKey = await this.write(async (tx) => {
        await this.access(entity).lockForChange(tx, user, id);
        const existing = await tx.attachment.findFirst({
          where: {
            id: attachmentId,
            companyId: user.companyId,
            ...ownFileWhere(entity, id),
          },
          select: {
            storageKey: true,
            contentType: true,
            uploadedById: true,
          },
        });
        if (!existing) throw new NotFoundException(MSG_NOT_FOUND);
        const removed = await tx.attachment.deleteMany({
          where: {
            id: attachmentId,
            companyId: user.companyId,
            ...ownFileWhere(entity, id),
          },
        });
        if (removed.count === 0) throw new NotFoundException(MSG_NOT_FOUND);
        await this.cleanup.dueNowWithin(tx, existing.storageKey);
        await this.audit.record(tx, user, [
          fileDeletedEntry(entity, id, {
            attachmentId,
            kind: fileKindOf(existing.contentType),
            uploadedById: existing.uploadedById,
          }),
        ]);
        return existing.storageKey;
      });
      // After the commit. A failure leaves a private file nobody can reach, for
      // the job to remove; the request still succeeds.
      try {
        await this.cleanup.remove(storageKey);
      } catch (error) {
        this.logger.error(
          `[attachments:delete] content not removed attachment=${attachmentId}: ${describeSafe(error)}`,
        );
      }
      this.logger.log(
        `[attachments:delete] actor=${user.id} entity=${entity} record=${id} attachment=${attachmentId}`,
      );
      return { id: attachmentId };
    } catch (error) {
      throw this.fail('delete', error, MSG_SAVE_FAILED);
    }
  }

  // --- helpers -----------------------------------------------------------------

  /**
   * After a failed upload (5.4, step 5). Claiming the clean-up row means the
   * saving transaction can no longer settle it, so the content may go. Row
   * not found: the transaction did commit and only the answer was lost, or the
   * job already finished; the file row tells which. Returns the saved file in
   * the first case, otherwise null.
   */
  private async settleFailedUpload(
    user: AuthUser,
    attachmentId: string,
    storageKey: string,
  ): Promise<RecordFile | null> {
    return settleUpload(
      this.cleanup,
      storageKey,
      async () => {
        const row = await this.prisma.attachment.findFirst({
          where: { id: attachmentId, companyId: user.companyId },
          select: ATTACHMENT_SELECT,
        });
        return row === null ? null : this.toRecordFile(user, row);
      },
      (error) => {
        this.logger.error(
          `[attachments:upload] could not settle the upload attachment=${attachmentId}: ${describeSafe(error)}`,
        );
      },
    );
  }

  /** Gives the exact 409 of a read-only record (archived or converted) without a write. */
  private async refuseReadOnly(
    user: AuthUser,
    entity: AttachmentEntity,
    id: string,
  ): Promise<void> {
    await this.prisma.$transaction(
      (tx) => this.access(entity).lockForChange(tx, user, id),
      DEFAULT_TX_OPTIONS,
    );
  }

  private countFiles(user: AuthUser, home: FileHome): Promise<number> {
    return this.prisma.attachment.count({
      where: {
        companyId: user.companyId,
        ...ownFileWhere(home.entity, home.id),
      },
    });
  }

  private access(entity: AttachmentEntity): FileHomeAccess {
    switch (entity) {
      case 'LEADS':
        return this.leads;
      case 'ACCOUNTS':
        return this.accounts;
      case 'CONTACTS':
        return this.contacts;
      case 'DEALS':
        return this.deals;
      case SERVICE_CYCLES_HOME:
        return this.work;
      default: {
        const unreachable: never = entity;
        return unreachable;
      }
    }
  }

  private scopes(user: AuthUser): TimelineScopes {
    return {
      leads: this.leads.viewWhere(user),
      accounts: this.accounts.viewWhere(user),
      contacts: this.contacts.viewWhere(user),
      deals: this.deals.viewWhere(user),
    };
  }

  /**
   * One file as the reader sees it. The home is proved visible by the query
   * that returned the row (or by the record's own access check), so its name
   * may be shown. Actions follow the home. Never carries the storage key.
   */
  private toRecordFile(user: AuthUser, row: AttachmentRow): RecordFile | null {
    const home = fileHomeOf(row);
    if (home === null) return null;
    let name = '';
    let readOnly: boolean;
    switch (home.entity) {
      case 'LEADS':
        name = row.lead?.name ?? '';
        readOnly =
          row.lead === null ||
          row.lead.archivedAt !== null ||
          row.lead.status === 'CONVERTED';
        break;
      case 'ACCOUNTS':
        name = row.account?.name ?? '';
        readOnly = row.account === null || row.account.archivedAt !== null;
        break;
      case 'CONTACTS':
        name = row.contact
          ? fullName(row.contact.firstName, row.contact.lastName)
          : '';
        readOnly = row.contact === null || row.contact.archivedAt !== null;
        break;
      case 'DEALS':
        name = row.deal?.title ?? '';
        readOnly = row.deal === null || row.deal.archivedAt !== null;
        break;
      case SERVICE_CYCLES_HOME:
        name = row.serviceCycle?.service.name ?? '';
        // Work is never archived; a missing row cannot be changed.
        readOnly = row.serviceCycle === null;
        break;
      default: {
        const unreachable: never = home.entity;
        return unreachable;
      }
    }
    return {
      id: row.id,
      fileName: row.fileName,
      contentType: row.contentType,
      byteSize: row.byteSize,
      uploadedBy: row.uploadedBy,
      createdAt: row.createdAt.toISOString(),
      previewable: isPreviewableType(row.contentType),
      home: { entity: home.entity, id: home.id, name },
      actions: attachmentActions(user, home.entity, row.uploadedById, readOnly),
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
    this.logger.error(`[attachments:${method}] ${describeSafe(error)}`);
    return new InternalServerErrorException(fallbackMessage);
  }
}
