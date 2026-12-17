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
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { AuditService } from '../audit/audit.service';
import { hasPermission } from '../common/authorization/has-permission';
import {
  ATTACHMENT_MAX_BYTES,
  ATTACHMENTS_PER_RECORD_MAX,
  DEFAULT_TX_OPTIONS,
} from '../common/constants';
import { hasCode, isDeadlock } from '../common/db-helpers';
import { describeError } from '../common/errors/describe-error';
import { fieldError } from '../common/errors/field-error';
import { FORBIDDEN_MESSAGE } from '../common/guards/permission.guard';
import type { AuthUser } from '../common/types/auth-user';
import type { RecordAccess } from '../common/types/record-access';
import { PermissionModule, Prisma } from '../generated/prisma/client';
import { LeadsService } from '../leads/leads.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  STORAGE_PROVIDER,
  StorageFileMissingError,
  type StorageProvider,
} from '../storage/storage.types';
import type {
  FileDownload,
  LeadAttachment,
  Paginated,
  UploadedFileData,
} from './attachments.types';
import {
  cleanFileName,
  contentDisposition,
  detectFileType,
  isPreviewableType,
  MSG_FILE_TYPE,
} from './file-type';

const MSG_NOT_FOUND = 'File not found';
const MSG_GONE = 'This file is no longer available';
const MSG_NO_FILE = 'Choose a file';
const MSG_LIMIT = `A lead can have up to ${ATTACHMENTS_PER_RECORD_MAX} files`;
const MSG_NOT_SAVED = 'The file could not be saved. Try again';
const MSG_CHANGED =
  'This lead was just changed by someone else. Reload and try again';
const MSG_LOAD_FAILED = 'Failed to load files';
const MSG_SAVE_FAILED = 'Failed to save file';

const ATTACHMENT_SELECT = {
  id: true,
  fileName: true,
  contentType: true,
  byteSize: true,
  uploadedById: true,
  createdAt: true,
  uploadedBy: { select: { id: true, name: true, isActive: true } },
} satisfies Prisma.AttachmentSelect;

type AttachmentRow = Prisma.AttachmentGetPayload<{
  select: typeof ATTACHMENT_SELECT;
}>;

/**
 * Files on leads. The lead is reached only through `RecordAccess`; this module
 * reads and writes the Attachment table and nothing else. No disk access
 * happens while a row is locked, and no file name enters a log.
 */
@Injectable()
export class AttachmentsService {
  private readonly logger = new Logger(AttachmentsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    @Inject(LeadsService) private readonly leads: RecordAccess,
    @Inject(STORAGE_PROVIDER) private readonly storage: StorageProvider,
  ) {}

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

  /** As the notes' version: files are never deleted and storage is not touched. */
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

  async list(
    user: AuthUser,
    leadId: string,
  ): Promise<Paginated<LeadAttachment>> {
    try {
      const { readOnly } = await this.leads.assertCanView(user, leadId);
      const where: Prisma.AttachmentWhereInput = {
        companyId: user.companyId,
        leadId,
      };
      const [total, rows] = await Promise.all([
        this.prisma.attachment.count({ where }),
        this.prisma.attachment.findMany({
          where,
          orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
          take: ATTACHMENTS_PER_RECORD_MAX,
          select: ATTACHMENT_SELECT,
        }),
      ]);
      return {
        items: rows.map((row) => this.toAttachment(user, row, readOnly)),
        total,
        page: 1,
        limit: ATTACHMENTS_PER_RECORD_MAX,
      };
    } catch (error) {
      throw this.fail('list', error, MSG_LOAD_FAILED);
    }
  }

  async upload(
    user: AuthUser,
    leadId: string,
    file: UploadedFileData | undefined,
  ): Promise<LeadAttachment> {
    const id = randomUUID();
    let key: string | null = null;
    try {
      // 1. Everything that can be refused is refused before anything is on disk.
      const { readOnly } = await this.leads.assertCanView(user, leadId);
      if (readOnly) await this.refuseReadOnly(user, leadId);
      if (file === undefined || file.buffer.length === 0) {
        throw fieldError('file', MSG_NO_FILE);
      }
      if (file.buffer.length > ATTACHMENT_MAX_BYTES) {
        throw new PayloadTooLargeException('File too large');
      }
      const detected = detectFileType(file.originalname, file.buffer);
      if (detected === null) throw fieldError('file', MSG_FILE_TYPE);
      const fileName = cleanFileName(file.originalname, detected.ext);
      if ((await this.countFiles(user, leadId)) >= ATTACHMENTS_PER_RECORD_MAX) {
        throw new ConflictException(MSG_LIMIT);
      }

      // 2. Save the file, outside any transaction.
      const storageKey = `attachments/${user.companyId}/leads/${leadId}/${randomUUID()}.${detected.ext}`;
      try {
        await this.storage.save(storageKey, file.buffer, detected.contentType);
      } catch (error) {
        this.logger.error(
          `[attachments:upload] disk write failed lead=${leadId}: ${describeError(error)}`,
        );
        throw new InternalServerErrorException(MSG_NOT_SAVED);
      }
      key = storageKey;

      // 3. The row, under the lead lock, which also makes the limit exact.
      const row = await this.write(async (tx) => {
        await this.leads.lockForChange(tx, user, leadId);
        const count = await tx.attachment.count({
          where: { companyId: user.companyId, leadId },
        });
        if (count >= ATTACHMENTS_PER_RECORD_MAX) {
          throw new ConflictException(MSG_LIMIT);
        }
        const created = await tx.attachment.create({
          data: {
            id,
            companyId: user.companyId,
            storageKey,
            fileName,
            contentType: detected.contentType,
            byteSize: file.buffer.length,
            uploadedById: user.id,
            leadId,
          },
          select: ATTACHMENT_SELECT,
        });
        await this.audit.record(tx, user, [
          {
            action: 'lead.file_added',
            entityId: leadId,
            after: { attachmentId: created.id, fileName },
          },
        ]);
        return created;
      });
      this.logger.log(
        `[attachments:upload] actor=${user.id} lead=${leadId} attachment=${row.id}`,
      );
      return this.toAttachment(user, row, false);
    } catch (error) {
      // 4. Keep the file only when the row is really there.
      const survivor =
        key === null ? null : await this.settleAfterFailure(id, key, leadId);
      if (survivor !== null) return this.toAttachment(user, survivor, false);
      throw this.fail('upload', error, MSG_SAVE_FAILED);
    }
  }

  async remove(
    user: AuthUser,
    leadId: string,
    attachmentId: string,
  ): Promise<{ id: string }> {
    try {
      const storageKey = await this.write(async (tx) => {
        await this.leads.lockForChange(tx, user, leadId);
        const existing = await tx.attachment.findFirst({
          where: { id: attachmentId, companyId: user.companyId, leadId },
          select: {
            id: true,
            fileName: true,
            storageKey: true,
            uploadedById: true,
          },
        });
        if (!existing) throw new NotFoundException(MSG_NOT_FOUND);
        if (
          existing.uploadedById !== user.id &&
          !hasPermission(user, PermissionModule.LEADS, 'delete')
        ) {
          throw new ForbiddenException(FORBIDDEN_MESSAGE);
        }
        const removed = await tx.attachment.deleteMany({
          where: { id: attachmentId, companyId: user.companyId, leadId },
        });
        if (removed.count === 0) throw new NotFoundException(MSG_NOT_FOUND);
        await this.audit.record(tx, user, [
          {
            action: 'lead.file_deleted',
            entityId: leadId,
            before: { attachmentId, fileName: existing.fileName },
          },
        ]);
        return existing.storageKey;
      });
      // After commit: a failure here leaves a file nobody can reach, not a failed request.
      try {
        await this.storage.delete(storageKey);
      } catch (error) {
        this.logger.error(
          `[attachments:delete] file not removed from disk attachment=${attachmentId}: ${describeError(error)}`,
        );
      }
      this.logger.log(
        `[attachments:delete] actor=${user.id} lead=${leadId} attachment=${attachmentId}`,
      );
      return { id: attachmentId };
    } catch (error) {
      throw this.fail('delete', error, MSG_SAVE_FAILED);
    }
  }

  /** Allowed on archived and converted leads: only the view permission and scope count. */
  async download(
    user: AuthUser,
    leadId: string,
    attachmentId: string,
  ): Promise<FileDownload> {
    try {
      await this.leads.assertCanView(user, leadId);
      const row = await this.prisma.attachment.findFirst({
        where: { id: attachmentId, companyId: user.companyId, leadId },
        select: {
          id: true,
          fileName: true,
          contentType: true,
          storageKey: true,
        },
      });
      if (!row) throw new NotFoundException(MSG_NOT_FOUND);
      let opened;
      try {
        // Opened before any header is sent, so a missing file is a clean 404.
        opened = await this.storage.open(row.storageKey);
      } catch (error) {
        if (error instanceof StorageFileMissingError) {
          this.logger.error(
            `[attachments:download] row without file attachment=${row.id}`,
          );
          throw new NotFoundException(MSG_GONE);
        }
        throw error;
      }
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
      throw this.fail('download', error, MSG_LOAD_FAILED);
    }
  }

  // --- helpers ---------------------------------------------------------------

  /** Gives the exact 409 of a read-only lead (archived or converted) without a write. */
  private async refuseReadOnly(user: AuthUser, leadId: string): Promise<void> {
    await this.prisma.$transaction(
      (tx) => this.leads.lockForChange(tx, user, leadId),
      DEFAULT_TX_OPTIONS,
    );
  }

  private countFiles(user: AuthUser, leadId: string): Promise<number> {
    return this.prisma.attachment.count({
      where: { companyId: user.companyId, leadId },
    });
  }

  /**
   * After a failed upload transaction: row absent means the file is deleted;
   * row present means the commit went through and only the answer was lost, so
   * the file stays; a failed lookup keeps the file and logs it.
   */
  private async settleAfterFailure(
    id: string,
    key: string,
    leadId: string,
  ): Promise<AttachmentRow | null> {
    let row: AttachmentRow | null;
    try {
      row = await this.prisma.attachment.findUnique({
        where: { id },
        select: ATTACHMENT_SELECT,
      });
    } catch (error) {
      this.logger.error(
        `[attachments:upload] could not check the row, file kept lead=${leadId} attachment=${id}: ${describeError(error)}`,
      );
      return null;
    }
    if (row !== null) return row;
    try {
      await this.storage.delete(key);
    } catch (error) {
      this.logger.error(
        `[attachments:upload] unused file not removed lead=${leadId} attachment=${id}: ${describeError(error)}`,
      );
    }
    return null;
  }

  private toAttachment(
    user: AuthUser,
    row: AttachmentRow,
    readOnly: boolean,
  ): LeadAttachment {
    const mine = row.uploadedById === user.id;
    return {
      id: row.id,
      fileName: row.fileName,
      contentType: row.contentType,
      byteSize: row.byteSize,
      uploadedBy: row.uploadedBy,
      createdAt: row.createdAt.toISOString(),
      previewable: isPreviewableType(row.contentType),
      actions: {
        delete:
          !readOnly &&
          hasPermission(user, PermissionModule.LEADS, 'edit') &&
          (mine || hasPermission(user, PermissionModule.LEADS, 'delete')),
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
    this.logger.error(`[attachments:${method}] ${describeError(error)}`);
    return new InternalServerErrorException(fallbackMessage);
  }
}
