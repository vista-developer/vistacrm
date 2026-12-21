import {
  ConflictException,
  Inject,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
  HttpException,
  PayloadTooLargeException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { UploadedFileData } from '../../attachments/attachments.types';
import { AuditService } from '../../audit/audit.service';
import { BrandingService } from '../../branding/branding.service';
import { companyClock, companyDay } from '../../common/company-time';
import {
  DEFAULT_TX_OPTIONS,
  SIGNED_COPY_MAX_BYTES,
} from '../../common/constants';
import { isDeadlock } from '../../common/db-helpers';
import {
  describeError,
  describeStorageError,
} from '../../common/errors/describe-error';
import { fieldError } from '../../common/errors/field-error';
import { cleanFileName, detectFileType } from '../../common/file-type';
import type { AuthUser } from '../../common/types/auth-user';
import { DealsService } from '../../deals/deals.service';
import { fillSlots } from '../../document-html/assets';
import { longDate } from '../../document-html/format';
import { signedBlock } from '../../document-html/signed-block';
import type { Prisma } from '../../generated/prisma/client';
import { PdfService } from '../../pdf/pdf.service';
import { PrismaService } from '../../prisma/prisma.service';
import { FileCleanupService } from '../../storage/file-cleanup.service';
import { settleFailedUpload } from '../../storage/settle-upload';
import {
  STORAGE_PROVIDER,
  type StorageProvider,
} from '../../storage/storage.types';
import { fileSafeNumber } from '../quotation-content';
import { lockSeriesById } from '../quotation-decision';
import { quotationScope } from '../quotation-rows';
import { assertCanAddSignedCopy } from '../quotation-status';
import { MSG_NOT_SIGNED_ONLINE } from './public-state';
import type { PublicFile } from './public.types';
import { parseStrokes, strokesPath } from './signature-strokes';
import { readStoredFile } from '../../sales-documents/stored-read';

const MSG_NOT_FOUND = 'Quotation not found';
const MSG_NO_COPY = 'There is no signed copy';
const MSG_FILE_REQUIRED = 'Choose a file';
const MSG_FILE_TYPE = 'Use a PDF, JPG or PNG file';
const MSG_NOT_SAVED = 'The file could not be saved. Try again';
const MSG_COPY_UNREADABLE = 'The signed copy could not be read';

const COPY_TYPES: readonly string[] = [
  'application/pdf',
  'image/png',
  'image/jpeg',
];

export type SignedCopyDownload = {
  content: Buffer;
  filename: string;
  contentType: string;
};

/**
 * The signed copy of a quotation (plan 19b, 5.6): the PDF made from what the
 * client signed online, and the paper copy staff upload for an acceptance
 * they recorded themselves. The stored PDF as sent never changes. No
 * transaction is open while Chromium prints or a file is read or written.
 */
@Injectable()
export class SignedCopyService {
  private readonly logger = new Logger(SignedCopyService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly deals: DealsService,
    private readonly pdf: PdfService,
    private readonly branding: BrandingService,
    private readonly cleanup: FileCleanupService,
    @Inject(STORAGE_PROVIDER) private readonly storage: StorageProvider,
  ) {}

  // --- the online-signed PDF -----------------------------------------------------

  /** Made on the first request, then streamed from storage. 404 when not signed online. */
  async onlineSignedPdf(
    companyId: string,
    quotationId: string,
  ): Promise<PublicFile> {
    const sig = await this.prisma.quotationSignature.findFirst({
      where: { quotationId, companyId },
      select: {
        id: true,
        signerName: true,
        signerJobTitle: true,
        strokes: true,
        statement: true,
        ipAddress: true,
        pdfSha256: true,
        signedAt: true,
        signedPdfStorageKey: true,
        quotation: {
          select: {
            number: true,
            version: true,
            htmlStorageKey: true,
            company: { select: { timezone: true } },
          },
        },
      },
    });
    if (sig === null) throw new NotFoundException(MSG_NOT_SIGNED_ONLINE);
    const filename = `${fileSafeNumber(sig.quotation.number)}-v${sig.quotation.version}-signed.pdf`;
    if (sig.signedPdfStorageKey !== null) {
      return {
        content: await this.read(sig.signedPdfStorageKey, quotationId),
        filename,
      };
    }

    // Made now: no transaction is open.
    const htmlKey = sig.quotation.htmlStorageKey;
    const strokes = parseStrokes(sig.strokes);
    if (htmlKey === null || strokes === null) {
      this.logger.error(
        `[quotations:signedPdf] cannot make the copy quotation=${quotationId}`,
      );
      throw new InternalServerErrorException(MSG_COPY_UNREADABLE);
    }
    const stored = (await this.read(htmlKey, quotationId)).toString('utf8');
    const zone = sig.quotation.company.timezone;
    const filled = fillSlots(stored, {
      signature: signedBlock({
        name: sig.signerName,
        jobTitle: sig.signerJobTitle,
        signedAtText: `${longDate(companyDay(sig.signedAt, zone))}, ${companyClock(sig.signedAt, zone)} (${zone})`,
        ipAddress: sig.ipAddress,
        signatureId: sig.id,
        pdfSha256: sig.pdfSha256,
        statement: sig.statement,
        path: strokesPath(strokes),
      }),
    });
    const assets = await this.branding.assetsFor(
      companyId,
      this.pdf.imageIdsOf(stored),
    );
    const printed = await this.pdf.printHtml(filled, assets);

    const key = `documents/${companyId}/quotation/${quotationId}/signed/${randomUUID()}.pdf`;
    await this.cleanup.expect(key);
    let won = false;
    try {
      try {
        await this.storage.save(key, printed, 'application/pdf');
      } catch (error) {
        this.logger.error(
          `[quotations:signedPdf] storage write failed quotation=${quotationId}: ${describeStorageError(error)}`,
        );
        throw new InternalServerErrorException(MSG_NOT_SAVED);
      }
      won = await this.prisma.$transaction(async (tx) => {
        const set = await tx.quotationSignature.updateMany({
          where: { id: sig.id, signedPdfStorageKey: null },
          data: { signedPdfStorageKey: key },
        });
        if (set.count !== 1) return false;
        if (!(await this.cleanup.settleWithin(tx, key))) {
          throw new InternalServerErrorException(MSG_NOT_SAVED);
        }
        return true;
      }, DEFAULT_TX_OPTIONS);
    } catch (error) {
      await this.settleFailed(key, quotationId);
      throw error;
    }
    if (won) return { content: printed, filename };
    // Another request made it first: ours goes, theirs is served.
    await this.settleFailed(key, quotationId);
    const winner = await this.prisma.quotationSignature.findFirst({
      where: { id: sig.id },
      select: { signedPdfStorageKey: true },
    });
    if (winner?.signedPdfStorageKey == null) {
      throw new InternalServerErrorException(MSG_COPY_UNREADABLE);
    }
    return {
      content: await this.read(winner.signedPdfStorageKey, quotationId),
      filename,
    };
  }

  // --- staff download ------------------------------------------------------------

  /** The signed PDF, or the uploaded paper copy. Scope is checked on the quotation. */
  async open(user: AuthUser, id: string): Promise<SignedCopyDownload> {
    const row = await this.prisma.quotation.findFirst({
      where: { id, ...quotationScope(user) },
      select: {
        id: true,
        signature: { select: { id: true } },
        signedFile: {
          select: { storageKey: true, fileName: true, contentType: true },
        },
      },
    });
    if (row === null) throw new NotFoundException(MSG_NOT_FOUND);
    this.logger.log(`[quotations:signedCopy] actor=${user.id} quotation=${id}`);
    if (row.signature !== null) {
      const file = await this.onlineSignedPdf(user.companyId, id);
      return { ...file, contentType: 'application/pdf' };
    }
    if (row.signedFile === null) throw new NotFoundException(MSG_NO_COPY);
    return {
      content: await this.read(row.signedFile.storageKey, id),
      filename: row.signedFile.fileName,
      contentType: row.signedFile.contentType,
    };
  }

  // --- the paper copy ------------------------------------------------------------

  /** Adds the file, or replaces the one there. Same steps as an attachment upload. */
  async addOffline(
    user: AuthUser,
    id: string,
    file: UploadedFileData | undefined,
  ): Promise<void> {
    let reserved: string | null = null;
    try {
      // 1. Everything that can be refused is refused before anything is stored.
      const row = await this.prisma.quotation.findFirst({
        where: { id, ...quotationScope(user) },
        select: {
          status: true,
          decidedVia: true,
          deal: { select: { archivedAt: true } },
        },
      });
      if (row === null) throw new NotFoundException(MSG_NOT_FOUND);
      assertCanAddSignedCopy({
        status: row.status,
        decidedVia: row.decidedVia,
        deal: { archived: row.deal.archivedAt !== null },
      });
      if (file === undefined || file.buffer.length === 0) {
        throw fieldError('file', MSG_FILE_REQUIRED);
      }
      if (file.buffer.length > SIGNED_COPY_MAX_BYTES) {
        throw new PayloadTooLargeException('File too large');
      }
      const detected = detectFileType(file.originalname, file.buffer);
      if (detected === null || !COPY_TYPES.includes(detected.contentType)) {
        throw fieldError('file', MSG_FILE_TYPE);
      }
      const fileName = cleanFileName(file.originalname, detected.ext);

      // 2. The database knows the content may go, until the row is saved.
      const key = `documents/${user.companyId}/quotation/${id}/signed/${randomUUID()}.${detected.ext}`;
      await this.cleanup.expect(key);
      reserved = key;

      // 3. Save the content. No transaction is open.
      try {
        await this.storage.save(key, file.buffer, detected.contentType);
      } catch (error) {
        this.logger.error(
          `[quotations:signedCopy] storage write failed quotation=${id}: ${describeStorageError(error)}`,
        );
        throw new InternalServerErrorException(MSG_NOT_SAVED);
      }

      // 4. One transaction. Lock order: deal, quotation rows, the file row, FileCleanup, audit.
      const write = (tx: Prisma.TransactionClient): Promise<void> =>
        this.saveCopyWithin(tx, user, id, {
          key,
          fileName,
          contentType: detected.contentType,
          byteSize: file.buffer.length,
        });
      try {
        await this.prisma.$transaction(write, DEFAULT_TX_OPTIONS);
      } catch (error) {
        if (!isDeadlock(error)) throw error;
        await this.prisma.$transaction(write, DEFAULT_TX_OPTIONS);
      }
      this.logger.log(
        `[quotations:signedCopy] actor=${user.id} quotation=${id} added`,
      );
    } catch (error) {
      if (reserved !== null) {
        const survivor = await settleFailedUpload(
          this.cleanup,
          reserved,
          () =>
            this.prisma.quotationSignedFile.findFirst({
              where: { storageKey: reserved as string },
              select: { id: true },
            }),
          (problem) => {
            this.logger.error(
              `[quotations:signedCopy] could not settle a stored file quotation=${id}: ${describeError(problem)}`,
            );
          },
        );
        // The row did commit and only the answer was lost.
        if (survivor !== null) return;
      }
      throw this.fail(error);
    }
  }

  private async saveCopyWithin(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    id: string,
    saved: {
      key: string;
      fileName: string;
      contentType: string;
      byteSize: number;
    },
  ): Promise<void> {
    const { facts } = await lockSeriesById(
      tx,
      this.deals,
      user.companyId,
      id,
      quotationScope(user),
    );
    assertCanAddSignedCopy(facts);
    const existing = await tx.quotationSignedFile.findUnique({
      where: { quotationId: id },
      select: { id: true, storageKey: true },
    });
    if (existing === null) {
      await tx.quotationSignedFile.create({
        data: {
          companyId: user.companyId,
          quotationId: id,
          storageKey: saved.key,
          fileName: saved.fileName,
          contentType: saved.contentType,
          byteSize: saved.byteSize,
          uploadedById: user.id,
        },
        select: { id: true },
      });
    } else {
      await tx.quotationSignedFile.update({
        where: { id: existing.id },
        data: {
          storageKey: saved.key,
          fileName: saved.fileName,
          contentType: saved.contentType,
          byteSize: saved.byteSize,
          uploadedById: user.id,
          createdAt: new Date(),
        },
        select: { id: true },
      });
      await this.cleanup.dueNowWithin(tx, existing.storageKey);
    }
    if (!(await this.cleanup.settleWithin(tx, saved.key))) {
      // The job took it during a very slow upload: the content may be gone.
      throw new InternalServerErrorException(MSG_NOT_SAVED);
    }
    await this.audit.record(tx, user, [
      {
        action: 'quotation.signed_copy_added',
        entityId: id,
        after: {
          kind: saved.contentType === 'application/pdf' ? 'PDF' : 'IMAGE',
          replaced: existing !== null,
        },
      },
    ]);
  }

  // --- helpers -------------------------------------------------------------------

  private async read(key: string, quotationId: string): Promise<Buffer> {
    try {
      return await readStoredFile(this.storage, key);
    } catch (error) {
      this.logger.error(
        `[quotations:signedCopy] stored file unreadable quotation=${quotationId}: ${describeStorageError(error)}`,
      );
      throw new InternalServerErrorException(MSG_COPY_UNREADABLE);
    }
  }

  /** Our unused file goes, unless a row did take it. Never throws. */
  private async settleFailed(key: string, quotationId: string): Promise<void> {
    await settleFailedUpload(
      this.cleanup,
      key,
      () =>
        this.prisma.quotationSignature.findFirst({
          where: { signedPdfStorageKey: key },
          select: { id: true },
        }),
      (error) => {
        this.logger.error(
          `[quotations:signedPdf] could not settle a stored file quotation=${quotationId}: ${describeError(error)}`,
        );
      },
    );
  }

  private fail(error: unknown): HttpException {
    if (error instanceof HttpException) return error;
    if (isDeadlock(error)) return new ConflictException(MSG_NOT_SAVED);
    this.logger.error(`[quotations:signedCopy] ${describeError(error)}`);
    return new InternalServerErrorException(MSG_NOT_SAVED);
  }
}
