import {
  ConflictException,
  HttpException,
  Inject,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
  PayloadTooLargeException,
  type OnModuleInit,
} from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import { AuditService } from '../audit/audit.service';
import type { BrandImageValues } from '../audit/audit.types';
import {
  BRAND_IMAGE_CACHE_BYTES,
  DEFAULT_TX_OPTIONS,
} from '../common/constants';
import { BRAND_IMAGE_LIMITS } from '../common/constants';
import {
  hasCode,
  isDeadlock,
  isForeignKeyViolation,
} from '../common/db-helpers';
import {
  describeError,
  describeStorageError,
} from '../common/errors/describe-error';
import { fieldError } from '../common/errors/field-error';
import { cleanFileName, detectFileType } from '../common/file-type';
import { imageSize } from '../common/image-size';
import type { AuthUser } from '../common/types/auth-user';
import type { Paginated } from '../common/types/paginated';
import type { TemplateImageSlot } from '../document-html/content';
import type { BrandImageKind, Prisma } from '../generated/prisma/client';
import { PdfService } from '../pdf/pdf.service';
import { PrismaService } from '../prisma/prisma.service';
import { FileCleanupService } from '../storage/file-cleanup.service';
import { settleFailedUpload } from '../storage/settle-upload';
import {
  STORAGE_PROVIDER,
  StorageFileMissingError,
  type StorageProvider,
} from '../storage/storage.types';
import { StoredContentRegistry } from '../storage/stored-content.registry';
import {
  kindLabel,
  MSG_IMAGE_NO_FILE,
  MSG_IMAGE_NOT_FOUND,
  MSG_IMAGE_NOT_SAVED,
  MSG_IMAGE_TYPE,
  sizeMessage,
  unusableMessage,
  usageMessage,
} from './brand-image-rules';
import type { ListBrandImagesDto } from './dto/brand-image.dto';
import type {
  BrandImageDownload,
  BrandImageItem,
  BrandImageRef,
  PreparedImage,
  UploadedImageFile,
} from './branding.types';

const MSG_LOAD_FAILED = 'Failed to load images';
const MSG_BUSY = 'This is being changed right now. Try again';

const SLOT_KIND: Record<TemplateImageSlot, BrandImageKind> = {
  cover: 'COVER',
  watermark: 'WATERMARK',
  clientLogos: 'CLIENT_LOGOS',
  footerStrip: 'FOOTER_STRIP',
  qrCode: 'QR_CODE',
};

const SLOT_MESSAGE: Record<TemplateImageSlot, string> = {
  cover: 'Choose a cover photo from the library',
  watermark: 'Choose a watermark from the library',
  clientLogos: 'Choose a client logos image from the library',
  footerStrip: 'Choose a footer brand strip from the library',
  qrCode: 'Choose a QR code from the library',
};

const REF_SELECT = {
  id: true,
  kind: true,
  name: true,
  contentType: true,
  byteSize: true,
  width: true,
  height: true,
  createdAt: true,
} satisfies Prisma.BrandImageSelect;

const ITEM_SELECT = {
  ...REF_SELECT,
  _count: {
    select: {
      coverOf: true,
      watermarkOf: true,
      clientLogosOf: true,
      footerStripOf: true,
      qrCodeOf: true,
      quotationUses: true,
      proformaUses: true,
    },
  },
} satisfies Prisma.BrandImageSelect;

type RefRow = Prisma.BrandImageGetPayload<{ select: typeof REF_SELECT }>;
type ItemRow = Prisma.BrandImageGetPayload<{ select: typeof ITEM_SELECT }>;
type Counts = ItemRow['_count'];

function templatesOf(count: Counts): number {
  return (
    count.coverOf +
    count.watermarkOf +
    count.clientLogosOf +
    count.footerStripOf +
    count.qrCodeOf
  );
}

function toRef(row: RefRow): BrandImageRef {
  return {
    id: row.id,
    kind: row.kind,
    name: row.name,
    contentType: row.contentType === 'image/png' ? 'image/png' : 'image/jpeg',
    byteSize: row.byteSize,
    width: row.width,
    height: row.height,
    createdAt: row.createdAt.toISOString(),
  };
}

function auditValues(
  kind: BrandImageKind,
  image: Pick<PreparedImage, 'contentType' | 'byteSize' | 'width' | 'height'>,
): BrandImageValues {
  return {
    kind,
    contentType: image.contentType,
    byteSize: image.byteSize,
    width: image.width,
    height: image.height,
  };
}

type CacheEntry = { companyId: string; uri: string; bytes: number };

/**
 * The company's brand images (plan 19a, 5.7): upload, list, stream, delete
 * while unused, and the data the renderer needs. Images never change; a new
 * image is a new row. The company logo is a row of kind `LOGO` that only the
 * settings service manages, through `prepare`, `createWithin` and
 * `deleteIfUnusedWithin`.
 */
@Injectable()
export class BrandingService implements OnModuleInit {
  private readonly logger = new Logger(BrandingService.name);
  /** Insertion order is the recency order: a hit is re-inserted. */
  private readonly cache = new Map<string, CacheEntry>();
  private cacheBytes = 0;

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly pdf: PdfService,
    private readonly cleanup: FileCleanupService,
    private readonly stored: StoredContentRegistry,
    @Inject(STORAGE_PROVIDER) private readonly storage: StorageProvider,
  ) {}

  /** The clean-up job keeps the content of every image row. */
  onModuleInit(): void {
    this.stored.register({
      key: 'brand-images',
      isUsed: async (storageKey) =>
        (await this.prisma.brandImage.findFirst({
          where: { storageKey },
          select: { id: true },
        })) !== null,
    });
  }

  // --- reads ---------------------------------------------------------------------

  async list(
    user: AuthUser,
    query: ListBrandImagesDto,
  ): Promise<Paginated<BrandImageItem>> {
    try {
      const where: Prisma.BrandImageWhereInput = {
        companyId: user.companyId,
        kind: query.kind ?? { not: 'LOGO' },
      };
      const [total, rows] = await Promise.all([
        this.prisma.brandImage.count({ where }),
        this.prisma.brandImage.findMany({
          where,
          orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
          skip: (query.page - 1) * query.limit,
          take: query.limit,
          select: ITEM_SELECT,
        }),
      ]);
      return {
        items: rows.map((row) => this.toItem(row)),
        total,
        page: query.page,
        limit: query.limit,
      };
    } catch (error) {
      throw this.fail('list', error, MSG_LOAD_FAILED);
    }
  }

  /** The image for the library thumbnails; a logo is never served here. */
  async open(user: AuthUser, id: string): Promise<BrandImageDownload> {
    try {
      const row = await this.prisma.brandImage.findFirst({
        where: { id, companyId: user.companyId, kind: { not: 'LOGO' } },
        select: { storageKey: true, contentType: true },
      });
      if (row === null) throw new NotFoundException(MSG_IMAGE_NOT_FOUND);
      return await this.openKey(row.storageKey, row.contentType, id);
    } catch (error) {
      throw this.fail('open', error, MSG_LOAD_FAILED);
    }
  }

  /** The current company logo's content, for the settings preview. */
  async openLogo(
    companyId: string,
    id: string,
  ): Promise<BrandImageDownload | null> {
    const row = await this.prisma.brandImage.findFirst({
      where: { id, companyId, kind: 'LOGO' },
      select: { storageKey: true, contentType: true },
    });
    if (row === null) return null;
    try {
      return await this.openKey(row.storageKey, row.contentType, id);
    } catch (error) {
      if (error instanceof NotFoundException) return null;
      throw error;
    }
  }

  private async openKey(
    storageKey: string,
    contentType: string,
    id: string,
  ): Promise<BrandImageDownload> {
    try {
      const opened = await this.storage.open(storageKey);
      return { stream: opened.stream, contentType, size: opened.size };
    } catch (error) {
      if (error instanceof StorageFileMissingError) {
        this.logger.error(`[branding:open] content missing image=${id}`);
        throw new NotFoundException(MSG_IMAGE_NOT_FOUND);
      }
      throw error;
    }
  }

  /** What the company page shows about a logo row (never the key). */
  async logoInfo(
    db: Pick<Prisma.TransactionClient, 'brandImage'>,
    companyId: string,
    id: string,
  ): Promise<{
    contentType: 'image/png' | 'image/jpeg';
    byteSize: number;
    width: number;
    height: number;
    uploadedAt: string;
  } | null> {
    const row = await db.brandImage.findFirst({
      where: { id, companyId, kind: 'LOGO' },
      select: {
        contentType: true,
        byteSize: true,
        width: true,
        height: true,
        createdAt: true,
      },
    });
    if (row === null) return null;
    return {
      contentType: row.contentType === 'image/png' ? 'image/png' : 'image/jpeg',
      byteSize: row.byteSize,
      width: row.width,
      height: row.height,
      uploadedAt: row.createdAt.toISOString(),
    };
  }

  /** Rows of this company by id, for the template views. */
  async refs(
    db: Pick<Prisma.TransactionClient, 'brandImage'>,
    companyId: string,
    ids: readonly string[],
  ): Promise<Map<string, BrandImageRef>> {
    if (ids.length === 0) return new Map();
    const rows = await db.brandImage.findMany({
      where: { companyId, id: { in: [...ids] } },
      select: REF_SELECT,
    });
    return new Map(rows.map((row) => [row.id, toRef(row)]));
  }

  /**
   * Share-locks the images a template chooses (in id order) and checks that
   * each belongs to the company and has the slot's kind: a 400 on
   * `images.<slot>` otherwise. Null and absent slots are not looked at.
   */
  async lockSlots(
    tx: Pick<Prisma.TransactionClient, '$queryRaw' | 'brandImage'>,
    companyId: string,
    wanted: Readonly<Partial<Record<TemplateImageSlot, string | null>>>,
  ): Promise<void> {
    const entries = (
      Object.entries(wanted) as [TemplateImageSlot, string | null | undefined][]
    ).flatMap(([slot, id]) =>
      id === null || id === undefined ? [] : [{ slot, id }],
    );
    if (entries.length === 0) return;
    const ids = [...new Set(entries.map((entry) => entry.id))].sort();
    await tx.$queryRaw`
      SELECT "id" FROM "BrandImage"
      WHERE "id" = ANY(${ids}::uuid[]) AND "companyId" = ${companyId}::uuid
      ORDER BY "id" FOR SHARE`;
    const found = await tx.brandImage.findMany({
      where: { companyId, id: { in: ids } },
      select: { id: true, kind: true },
    });
    const kinds = new Map(found.map((row) => [row.id, row.kind]));
    for (const { slot, id } of entries) {
      if (kinds.get(id) !== SLOT_KIND[slot]) {
        throw fieldError(`images.${slot}`, SLOT_MESSAGE[slot]);
      }
    }
  }

  /**
   * Share-locks one image (the company logo being frozen into a quotation) so
   * it cannot be deleted before the send settles. Returns its id, or null
   * when it no longer exists for the company.
   */
  async lockLogoWithin(
    tx: Pick<Prisma.TransactionClient, '$queryRaw'>,
    companyId: string,
    id: string,
  ): Promise<string | null> {
    const rows = await tx.$queryRaw<{ id: string }[]>`
      SELECT "id" FROM "BrandImage"
      WHERE "id" = ${id}::uuid AND "companyId" = ${companyId}::uuid FOR SHARE`;
    return rows.length === 0 ? null : id;
  }

  // --- upload ----------------------------------------------------------------------

  /**
   * The template-image upload: checks, store, one transaction for the row, the
   * clean-up settle and the audit row.
   */
  async upload(
    user: AuthUser,
    kind: BrandImageKind,
    file: UploadedImageFile | undefined,
  ): Promise<BrandImageItem> {
    let prepared: PreparedImage | null = null;
    try {
      prepared = await this.prepare(user, kind, file);
      const saved = prepared;
      const id = await this.inTransaction(async (tx) => {
        const row = await this.createWithin(tx, user, saved, true);
        return row.id;
      });
      this.logger.log(
        `[branding:upload] actor=${user.id} image=${id} kind=${kind}`,
      );
      return await this.item(user.companyId, id);
    } catch (error) {
      if (prepared !== null) {
        const survivor = await this.abandon(user.companyId, prepared);
        if (survivor !== null) return await this.item(user.companyId, survivor);
      }
      throw this.fail('upload', error, MSG_IMAGE_NOT_SAVED);
    }
  }

  /**
   * Every refusal happens before anything is stored (size, real bytes,
   * dimensions, a trial decode); then the clean-up row is written and the
   * content saved with no transaction open. The caller must end with
   * `createWithin` in its transaction, or with `abandon`.
   */
  async prepare(
    user: AuthUser,
    kind: BrandImageKind,
    file: UploadedImageFile | undefined,
  ): Promise<PreparedImage> {
    if (file === undefined || file.buffer.length === 0) {
      throw fieldError('file', MSG_IMAGE_NO_FILE);
    }
    const limits = BRAND_IMAGE_LIMITS[kind];
    if (file.buffer.length > limits.maxBytes) {
      throw new PayloadTooLargeException(sizeMessage(kind));
    }
    const detected = detectFileType(file.originalname, file.buffer);
    if (
      detected === null ||
      (detected.contentType !== 'image/png' &&
        detected.contentType !== 'image/jpeg')
    ) {
      throw fieldError('file', MSG_IMAGE_TYPE);
    }
    const contentType = detected.contentType;
    const size = imageSize(file.buffer);
    if (
      size === null ||
      size.width > limits.maxPixels ||
      size.height > limits.maxPixels
    ) {
      throw fieldError('file', unusableMessage(kind));
    }
    // A busy or missing renderer is a 503 and nothing is stored.
    if (!(await this.pdf.checkImage(file.buffer, contentType))) {
      throw fieldError('file', unusableMessage(kind));
    }

    const extension = contentType === 'image/png' ? 'png' : 'jpg';
    const storageKey =
      kind === 'LOGO'
        ? `branding/${user.companyId}/logo/${randomUUID()}.${extension}`
        : `branding/${user.companyId}/images/${randomUUID()}.${extension}`;
    const prepared: PreparedImage = {
      kind,
      storageKey,
      contentType,
      byteSize: file.buffer.length,
      width: size.width,
      height: size.height,
      sha256: createHash('sha256').update(file.buffer).digest('hex'),
      name:
        kind === 'LOGO'
          ? 'Logo'
          : cleanFileName(file.originalname, extension).slice(0, 120),
    };
    await this.cleanup.expect(storageKey);
    try {
      await this.storage.save(storageKey, file.buffer, contentType);
    } catch (error) {
      this.logger.error(
        `[branding:prepare] storage write failed kind=${kind}: ${describeStorageError(error)}`,
      );
      await this.abandon(user.companyId, prepared);
      throw new InternalServerErrorException(MSG_IMAGE_NOT_SAVED);
    }
    return prepared;
  }

  /** In the caller's transaction: the row, the clean-up settle, optionally the audit row. */
  async createWithin(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    prepared: PreparedImage,
    audit: boolean,
  ): Promise<{ id: string }> {
    const row = await tx.brandImage.create({
      data: {
        companyId: user.companyId,
        kind: prepared.kind,
        storageKey: prepared.storageKey,
        contentType: prepared.contentType,
        byteSize: prepared.byteSize,
        width: prepared.width,
        height: prepared.height,
        sha256: prepared.sha256,
        name: prepared.name,
        createdById: user.id,
      },
      select: { id: true },
    });
    if (!(await this.cleanup.settleWithin(tx, prepared.storageKey))) {
      // The job took it during a very slow request: the content may be gone.
      throw new InternalServerErrorException(MSG_IMAGE_NOT_SAVED);
    }
    if (audit) {
      await this.audit.record(tx, user, [
        {
          action: 'brandimage.uploaded',
          entityId: row.id,
          after: auditValues(prepared.kind, prepared),
        },
      ]);
    }
    return row;
  }

  /**
   * After a failed save: claim the clean-up row and remove the content. When
   * the row was in fact saved (only the answer was lost) returns its id.
   */
  async abandon(
    companyId: string,
    prepared: PreparedImage,
  ): Promise<string | null> {
    const survivor = await settleFailedUpload(
      this.cleanup,
      prepared.storageKey,
      () =>
        this.prisma.brandImage.findFirst({
          where: { storageKey: prepared.storageKey, companyId },
          select: { id: true },
        }),
      (error) => {
        this.logger.error(
          `[branding:abandon] could not settle the upload: ${describeError(error)}`,
        );
      },
    );
    return survivor?.id ?? null;
  }

  // --- delete ----------------------------------------------------------------------

  async remove(user: AuthUser, id: string): Promise<{ id: string }> {
    let key: string | null = null;
    try {
      key = await this.inTransaction(async (tx) => {
        const locked = await this.lockRow(tx, user.companyId, id, false);
        if (locked === null) throw new NotFoundException(MSG_IMAGE_NOT_FOUND);
        const counts = await this.usage(tx, id);
        if (counts.templates + counts.quotations + counts.proformas > 0) {
          throw new ConflictException(
            usageMessage(counts.templates, counts.quotations, counts.proformas),
          );
        }
        await tx.brandImage.delete({ where: { id }, select: { id: true } });
        await this.cleanup.dueNowWithin(tx, locked.storageKey);
        await this.audit.record(tx, user, [
          {
            action: 'brandimage.deleted',
            entityId: id,
            before: auditValues(locked.kind, locked),
          },
        ]);
        return locked.storageKey;
      });
    } catch (error) {
      if (isForeignKeyViolation(error)) {
        throw new ConflictException(usageMessage(0, 0));
      }
      throw this.fail('remove', error, MSG_IMAGE_NOT_SAVED);
    }
    await this.removeContent(key);
    this.logger.log(`[branding:remove] actor=${user.id} image=${id}`);
    return { id };
  }

  /**
   * In the caller's transaction: deletes an image nothing uses (the replaced
   * company logo). Returns the storage key to remove after the commit, or null
   * when the image is still used and stays.
   */
  async deleteIfUnusedWithin(
    tx: Prisma.TransactionClient,
    companyId: string,
    id: string,
  ): Promise<string | null> {
    const locked = await this.lockRow(tx, companyId, id, true);
    if (locked === null) return null;
    const counts = await this.usage(tx, id);
    if (counts.templates + counts.quotations + counts.proformas > 0) {
      return null;
    }
    await tx.brandImage.delete({ where: { id }, select: { id: true } });
    await this.cleanup.dueNowWithin(tx, locked.storageKey);
    return locked.storageKey;
  }

  /** After the commit. A failure leaves a file nobody can reach, for the job. */
  async removeContent(key: string | null): Promise<void> {
    if (key === null) return;
    try {
      await this.cleanup.remove(key);
    } catch (error) {
      this.logger.error(
        `[branding:remove] content not removed: ${describeError(error)}`,
      );
    }
  }

  private async lockRow(
    tx: Prisma.TransactionClient,
    companyId: string,
    id: string,
    includeLogo: boolean,
  ): Promise<{
    storageKey: string;
    kind: BrandImageKind;
    contentType: 'image/png' | 'image/jpeg';
    byteSize: number;
    width: number;
    height: number;
  } | null> {
    const locked = await tx.$queryRaw<{ id: string }[]>`
      SELECT "id" FROM "BrandImage"
      WHERE "id" = ${id}::uuid AND "companyId" = ${companyId}::uuid
        AND (${includeLogo} OR "kind" <> 'LOGO'::"BrandImageKind")
      FOR UPDATE`;
    if (locked.length === 0) return null;
    const row = await tx.brandImage.findFirst({
      where: { id, companyId },
      select: {
        storageKey: true,
        kind: true,
        contentType: true,
        byteSize: true,
        width: true,
        height: true,
      },
    });
    if (row === null) return null;
    return {
      ...row,
      contentType: row.contentType === 'image/png' ? 'image/png' : 'image/jpeg',
    };
  }

  private async usage(
    tx: Pick<Prisma.TransactionClient, 'brandImage'>,
    id: string,
  ): Promise<{ templates: number; quotations: number; proformas: number }> {
    const row = await tx.brandImage.findUnique({
      where: { id },
      select: { _count: ITEM_SELECT._count },
    });
    if (row === null) return { templates: 0, quotations: 0, proformas: 0 };
    return {
      templates: templatesOf(row._count),
      quotations: row._count.quotationUses,
      proformas: row._count.proformaUses,
    };
  }

  // --- rendering data ----------------------------------------------------------------

  /**
   * Data URIs of the images, by id, for the renderer. Results are cached by id
   * (rows never change) up to a memory limit. A missing row, missing content or
   * any read error leaves that image out: a missing image never fails a render,
   * a send or a download.
   */
  async assetsFor(
    companyId: string,
    ids: readonly (string | null)[],
  ): Promise<Map<string, string>> {
    const out = new Map<string, string>();
    const wanted = [...new Set(ids.filter((id): id is string => id !== null))];
    const missing: string[] = [];
    for (const id of wanted) {
      const hit = this.cache.get(id);
      if (hit !== undefined && hit.companyId === companyId) {
        this.cache.delete(id);
        this.cache.set(id, hit);
        out.set(id, hit.uri);
      } else {
        missing.push(id);
      }
    }
    if (missing.length === 0) return out;
    let rows: {
      id: string;
      kind: BrandImageKind;
      storageKey: string;
      contentType: string;
    }[] = [];
    try {
      rows = await this.prisma.brandImage.findMany({
        where: { companyId, id: { in: missing } },
        select: { id: true, kind: true, storageKey: true, contentType: true },
      });
    } catch (error) {
      this.logger.warn(
        `[branding:assets] lookup failed reason=${describeError(error).split('\n')[0]}`,
      );
      return out;
    }
    const known = new Set(rows.map((row) => row.id));
    for (const id of missing) {
      if (!known.has(id)) this.skipped(id, 'missing_row');
    }
    for (const row of rows) {
      const bytes = await this.readContent(row.id, row.storageKey, row.kind);
      if (bytes === null) continue;
      const uri = `data:${row.contentType};base64,${bytes.toString('base64')}`;
      this.remember(row.id, { companyId, uri, bytes: uri.length });
      out.set(row.id, uri);
    }
    return out;
  }

  private skipped(id: string, reason: string): void {
    this.logger.warn(
      `[branding:assets] image skipped id=${id} reason=${reason}`,
    );
  }

  private async readContent(
    id: string,
    key: string,
    kind: BrandImageKind,
  ): Promise<Buffer | null> {
    let opened;
    try {
      opened = await this.storage.open(key);
    } catch (error) {
      this.skipped(
        id,
        error instanceof StorageFileMissingError ? 'missing' : 'unreadable',
      );
      return null;
    }
    const max = BRAND_IMAGE_LIMITS[kind].maxBytes;
    const chunks: Buffer[] = [];
    let total = 0;
    try {
      for await (const chunk of opened.stream as AsyncIterable<
        Buffer | string
      >) {
        const bytes = typeof chunk === 'string' ? Buffer.from(chunk) : chunk;
        total += bytes.length;
        if (total > max) {
          opened.stream.destroy();
          this.skipped(id, 'too_large');
          return null;
        }
        chunks.push(bytes);
      }
    } catch {
      opened.stream.destroy();
      this.skipped(id, 'unreadable');
      return null;
    }
    return Buffer.concat(chunks);
  }

  private remember(id: string, entry: CacheEntry): void {
    if (entry.bytes > BRAND_IMAGE_CACHE_BYTES) return;
    this.cache.set(id, entry);
    this.cacheBytes += entry.bytes;
    for (const [oldest, value] of this.cache) {
      if (this.cacheBytes <= BRAND_IMAGE_CACHE_BYTES) break;
      this.cache.delete(oldest);
      this.cacheBytes -= value.bytes;
    }
  }

  // --- helpers ---------------------------------------------------------------------

  private async item(companyId: string, id: string): Promise<BrandImageItem> {
    const row = await this.prisma.brandImage.findFirst({
      where: { id, companyId },
      select: ITEM_SELECT,
    });
    if (row === null) throw new NotFoundException(MSG_IMAGE_NOT_FOUND);
    return this.toItem(row);
  }

  private toItem(row: ItemRow): BrandImageItem {
    const templates = templatesOf(row._count);
    const quotations = row._count.quotationUses;
    const proformas = row._count.proformaUses;
    return {
      ...toRef(row),
      usage: { templates, quotations, proformas },
      canDelete: templates + quotations + proformas === 0,
    };
  }

  private inTransaction<T>(
    run: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    return this.prisma
      .$transaction(run, DEFAULT_TX_OPTIONS)
      .catch((error: unknown) => {
        if (!isDeadlock(error)) throw error;
        return this.prisma.$transaction(run, DEFAULT_TX_OPTIONS);
      });
  }

  private fail(
    method: string,
    error: unknown,
    fallbackMessage: string,
  ): HttpException {
    if (error instanceof HttpException) return error;
    if (hasCode(error, 'P2002') || isDeadlock(error)) {
      return new ConflictException(MSG_BUSY);
    }
    this.logger.error(`[branding:${method}] ${describeError(error)}`);
    return new InternalServerErrorException(fallbackMessage);
  }
}

export { kindLabel };
