import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
  PreconditionFailedException,
} from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import type { QuotationTemplateValues } from '../audit/audit.types';
import { BrandingService } from '../branding/branding.service';
import type { BrandImageRef } from '../branding/branding.types';
import { CatalogService } from '../catalog/catalog.service';
import { companyDay } from '../common/company-time';
import {
  DEFAULT_TX_OPTIONS,
  QUOTATION_TEMPLATES_MAX,
  QUOTATION_TEMPLATE_OPTIONS_MAX,
} from '../common/constants';
import { hasCode, isDeadlock, p2002Targets } from '../common/db-helpers';
import { describeError } from '../common/errors/describe-error';
import { issuesError } from '../common/errors/field-error';
import type { AuthUser } from '../common/types/auth-user';
import type { Paginated } from '../common/types/paginated';
import {
  parseTemplateContent,
  TEMPLATE_IMAGE_SLOTS,
  type PackageSnapshot,
  type QuotationContent,
  type TemplateContent,
  type TemplateImageSlot,
} from '../document-html/content';
import { SAMPLE_CLIENT, SAMPLE_LINES } from '../document-html/sample-view';
import type { DocumentView } from '../document-html/types';
import { Prisma, type BillingInterval } from '../generated/prisma/client';
import { PdfService } from '../pdf/pdf.service';
import { PrismaService } from '../prisma/prisma.service';
import { formatNumber, peekNumberValue, periodOf } from '../common/numbering';
import type { DocumentLook } from '../sales-documents/document-look';
import { quotationTotals } from '../sales-documents/quotation-totals';
import { SettingsService } from '../settings/settings.service';
import type {
  CreateQuotationTemplateDto,
  DuplicateQuotationTemplateDto,
  ListQuotationTemplatesDto,
  PreviewQuotationTemplateDto,
  TemplateImagesDto,
  UpdateQuotationTemplateDto,
} from './dto/quotation-template.dto';
import {
  buildQuotationContent,
  slotIds,
  withFreshIds,
  withPackages,
  type SnapshotTemplate,
} from './quotation-snapshot';
import type {
  QuotationTemplateDetail,
  QuotationTemplateListItem,
  QuotationTemplateOption,
} from './quotation-templates.types';
import { STANDARD_TEMPLATES } from './standard-templates';

const MSG_NOT_FOUND = 'Template not found';
const MSG_VERSION_REQUIRED = 'Reload and try again';
const MSG_VERSION = 'This template was just changed. Reload and try again';
const MSG_NAME_TAKEN = 'A template with this name already exists';
const MSG_ARCHIVE_DEFAULT = 'Make another template the default first';
const MSG_ARCHIVED = 'Unarchive the template first';
const MSG_TOO_MANY = `You can have up to ${QUOTATION_TEMPLATES_MAX} active templates. Archive one first`;
const MSG_EMPTY_UPDATE = 'Change at least one field';
const MSG_CHOOSE = 'Choose an active template';
const MSG_LOAD_FAILED = 'Failed to load templates';
const MSG_SAVE_FAILED = 'Failed to save the template';
const MSG_BUSY = 'This is being changed right now. Try again';

const LIST = {
  id: true,
  name: true,
  description: true,
  isDefault: true,
  archivedAt: true,
  primaryColor: true,
  accentColor: true,
  content: true,
  updatedAt: true,
  _count: { select: { quotations: true } },
} satisfies Prisma.QuotationTemplateSelect;

const FULL = {
  ...LIST,
  numberPrefix: true,
  pricingStyle: true,
  coverImageId: true,
  watermarkImageId: true,
  clientLogosImageId: true,
  footerStripImageId: true,
  qrCodeImageId: true,
  createdAt: true,
} satisfies Prisma.QuotationTemplateSelect;

type ListRow = Prisma.QuotationTemplateGetPayload<{ select: typeof LIST }>;
type FullRow = Prisma.QuotationTemplateGetPayload<{ select: typeof FULL }>;

const SLOT_COLUMN = {
  cover: 'coverImageId',
  watermark: 'watermarkImageId',
  clientLogos: 'clientLogosImageId',
  footerStrip: 'footerStripImageId',
  qrCode: 'qrCodeImageId',
} as const satisfies Record<TemplateImageSlot, string>;

function normalizeName(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

function sameVersion(header: string, updatedAt: Date): boolean {
  const bare = header.trim().replace(/^W\//, '').replace(/^"|"$/g, '');
  return bare === updatedAt.toISOString();
}

/** The stored JSON as content; damage is a 500 that names the template only by id. */
function contentOf(id: string, value: Prisma.JsonValue): TemplateContent {
  const parsed = parseTemplateContent(value);
  if (!parsed.ok) {
    throw new InternalServerErrorException(MSG_LOAD_FAILED, {
      cause: `template ${id} content invalid`,
    });
  }
  return parsed.value;
}

/** Serialises template-set changes of one company without touching the org lock. */
async function lockTemplates(
  tx: Pick<Prisma.TransactionClient, '$executeRaw'>,
  companyId: string,
): Promise<void> {
  const key = `${companyId}:quotation-templates`;
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${key}))`;
}

function sectionsAudit(content: TemplateContent): string[] {
  return content.sections.map(
    (s) => `${s.kind}:${s.enabled ? 'on' : 'off'}:${s.title ?? ''}`,
  );
}

/** The kinds whose blocks, title or on/off state differ between two contents. */
function changedSections(
  before: TemplateContent,
  after: TemplateContent,
): string[] {
  const out = new Set<string>();
  const old = new Map(before.sections.map((s) => [s.id, s]));
  for (const section of after.sections) {
    const prev = old.get(section.id);
    if (
      prev === undefined ||
      JSON.stringify(prev) !== JSON.stringify(section)
    ) {
      out.add(section.kind);
    }
    old.delete(section.id);
  }
  for (const gone of old.values()) out.add(gone.kind);
  if (
    JSON.stringify(before.sections.map((s) => s.id)) !==
    JSON.stringify(after.sections.map((s) => s.id))
  ) {
    out.add('ORDER');
  }
  if (
    JSON.stringify(before.cover) !== JSON.stringify(after.cover) ||
    JSON.stringify(before.defaults) !== JSON.stringify(after.defaults)
  ) {
    out.add('COVER');
  }
  return [...out];
}

function imagesAudit(row: Record<TemplateImageSlot, string | null>): string[] {
  return TEMPLATE_IMAGE_SLOTS.flatMap((slot) =>
    row[slot] === null ? [] : [`${slot}:${row[slot]}`],
  );
}

/**
 * Quotation templates (plan 19a, 5.2). Company configuration, not owned
 * records: every read and write filters on `companyId`; there is no owner, so
 * `ownerScope()` does not apply and `configure` is checked by the guard.
 * Editing a template never changes a quotation (each holds its own copy).
 * Rendering never happens inside a transaction.
 */
@Injectable()
export class QuotationTemplatesService {
  private readonly logger = new Logger(QuotationTemplatesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly branding: BrandingService,
    private readonly catalog: CatalogService,
    private readonly settings: SettingsService,
    private readonly pdf: PdfService,
  ) {}

  // --- reads ---------------------------------------------------------------------

  async list(
    user: AuthUser,
    query: ListQuotationTemplatesDto,
  ): Promise<Paginated<QuotationTemplateListItem>> {
    try {
      const where: Prisma.QuotationTemplateWhereInput = {
        companyId: user.companyId,
        archivedAt: query.view === 'ARCHIVED' ? { not: null } : null,
        ...(query.search
          ? { name: { contains: query.search, mode: 'insensitive' } }
          : {}),
      };
      const order = this.orderOf(query.sort);
      const [total, rows] = await Promise.all([
        this.prisma.quotationTemplate.count({ where }),
        this.prisma.quotationTemplate.findMany({
          where,
          orderBy: [...order, { id: 'asc' }],
          skip: (query.page - 1) * query.limit,
          take: query.limit,
          select: LIST,
        }),
      ]);
      return {
        items: rows.map((row) => this.toListItem(row)),
        total,
        page: query.page,
        limit: query.limit,
      };
    } catch (error) {
      throw this.fail('list', error, MSG_LOAD_FAILED);
    }
  }

  private orderOf(
    sort: ListQuotationTemplatesDto['sort'],
  ): Prisma.QuotationTemplateOrderByWithRelationInput[] {
    switch (sort) {
      case undefined:
        return [{ isDefault: 'desc' }, { name: 'asc' }];
      case 'name':
        return [{ name: 'asc' }];
      case '-name':
        return [{ name: 'desc' }];
      case 'updatedAt':
        return [{ updatedAt: 'asc' }];
      case '-updatedAt':
        return [{ updatedAt: 'desc' }];
      default: {
        const unreachable: never = sort;
        return unreachable;
      }
    }
  }

  /** Names only, for the create dialog; readable with QUOTATIONS create. */
  async options(user: AuthUser): Promise<QuotationTemplateOption[]> {
    try {
      const rows = await this.prisma.quotationTemplate.findMany({
        where: { companyId: user.companyId, archivedAt: null },
        orderBy: [{ isDefault: 'desc' }, { name: 'asc' }],
        take: QUOTATION_TEMPLATE_OPTIONS_MAX,
        select: { id: true, name: true, description: true, isDefault: true },
      });
      return rows;
    } catch (error) {
      throw this.fail('options', error, MSG_LOAD_FAILED);
    }
  }

  async get(user: AuthUser, id: string): Promise<QuotationTemplateDetail> {
    try {
      return await this.detailWithin(this.prisma, user.companyId, id);
    } catch (error) {
      throw this.fail('get', error, MSG_LOAD_FAILED);
    }
  }

  // --- writes ----------------------------------------------------------------------

  async create(
    user: AuthUser,
    dto: CreateQuotationTemplateDto,
  ): Promise<QuotationTemplateDetail> {
    try {
      const detail = await this.write(async (tx) => {
        await lockTemplates(tx, user.companyId);
        await this.ensureDefault(tx, user.companyId);
        await this.assertRoom(tx, user.companyId);
        const [base] = STANDARD_TEMPLATES;
        if (base === undefined) throw new Error('No standard template');
        const content = withFreshIds(base.content);
        const created = await tx.quotationTemplate.create({
          data: {
            companyId: user.companyId,
            name: dto.name,
            normalizedName: normalizeName(dto.name),
            description: dto.description ?? null,
            primaryColor: base.primaryColor,
            accentColor: base.accentColor,
            pricingStyle: base.pricingStyle,
            content: content,
            createdById: user.id,
          },
          select: { id: true },
        });
        await this.audit.record(tx, user, [
          {
            action: 'quotationtemplate.created',
            entityId: created.id,
            after: {
              name: dto.name,
              description: dto.description ?? null,
              numberPrefix: null,
              primaryColor: base.primaryColor,
              accentColor: base.accentColor,
              pricingStyle: base.pricingStyle,
              sections: sectionsAudit(content),
              images: [],
              duplicatedFromId: null,
            },
          },
        ]);
        return this.detailWithin(tx, user.companyId, created.id);
      });
      this.logger.log(
        `[quotation-templates:create] actor=${user.id} template=${detail.id}`,
      );
      return detail;
    } catch (error) {
      throw this.fail('create', error, MSG_SAVE_FAILED);
    }
  }

  async duplicate(
    user: AuthUser,
    id: string,
    dto: DuplicateQuotationTemplateDto,
  ): Promise<QuotationTemplateDetail> {
    try {
      const detail = await this.write(async (tx) => {
        await lockTemplates(tx, user.companyId);
        const source = await tx.quotationTemplate.findFirst({
          where: { id, companyId: user.companyId },
          select: FULL,
        });
        if (source === null) throw new NotFoundException(MSG_NOT_FOUND);
        await this.assertRoom(tx, user.companyId);
        const content = withFreshIds(contentOf(source.id, source.content));
        const images = slotIds(source);
        await this.branding.lockSlots(tx, user.companyId, images);
        const created = await tx.quotationTemplate.create({
          data: {
            companyId: user.companyId,
            name: dto.name,
            normalizedName: normalizeName(dto.name),
            description: source.description,
            numberPrefix: source.numberPrefix,
            primaryColor: source.primaryColor,
            accentColor: source.accentColor,
            pricingStyle: source.pricingStyle,
            content: content,
            coverImageId: images.cover,
            watermarkImageId: images.watermark,
            clientLogosImageId: images.clientLogos,
            footerStripImageId: images.footerStrip,
            qrCodeImageId: images.qrCode,
            createdById: user.id,
          },
          select: { id: true },
        });
        await this.audit.record(tx, user, [
          {
            action: 'quotationtemplate.created',
            entityId: created.id,
            after: {
              name: dto.name,
              description: source.description,
              numberPrefix: source.numberPrefix,
              primaryColor: source.primaryColor,
              accentColor: source.accentColor,
              pricingStyle: source.pricingStyle,
              sections: sectionsAudit(content),
              images: imagesAudit(images),
              duplicatedFromId: source.id,
            },
          },
        ]);
        return this.detailWithin(tx, user.companyId, created.id);
      });
      this.logger.log(
        `[quotation-templates:duplicate] actor=${user.id} from=${id} template=${detail.id}`,
      );
      return detail;
    } catch (error) {
      throw this.fail('duplicate', error, MSG_SAVE_FAILED);
    }
  }

  async update(
    user: AuthUser,
    id: string,
    dto: UpdateQuotationTemplateDto,
    ifMatch: string | undefined,
  ): Promise<QuotationTemplateDetail> {
    if (ifMatch === undefined) {
      throw new HttpException(
        MSG_VERSION_REQUIRED,
        HttpStatus.PRECONDITION_REQUIRED,
      );
    }
    if (Object.values(dto).every((value) => value === undefined)) {
      throw new BadRequestException(MSG_EMPTY_UPDATE);
    }
    // The content is checked before any lock is taken, with the path of every problem.
    let content: TemplateContent | null = null;
    if (dto.content !== undefined) {
      const parsed = parseTemplateContent(dto.content);
      if (!parsed.ok) throw issuesError(parsed.issues);
      content = parsed.value;
    }
    try {
      const detail = await this.write(async (tx) => {
        const row = await this.lockOne(tx, user.companyId, id);
        if (!sameVersion(ifMatch, row.updatedAt)) {
          throw new PreconditionFailedException(MSG_VERSION);
        }
        if (row.archivedAt !== null) throw new ConflictException(MSG_ARCHIVED);

        const current = contentOf(row.id, row.content);
        const before = slotIds(row);
        const after = { ...before };
        if (dto.images !== undefined) {
          const wanted = this.wantedImages(dto.images);
          await this.branding.lockSlots(tx, user.companyId, wanted);
          for (const slot of TEMPLATE_IMAGE_SLOTS) {
            const value = wanted[slot];
            if (value !== undefined) after[slot] = value;
          }
        }
        const next = content ?? current;
        const data: Prisma.QuotationTemplateUpdateInput = {
          ...(dto.name === undefined
            ? {}
            : { name: dto.name, normalizedName: normalizeName(dto.name) }),
          ...(dto.description === undefined
            ? {}
            : { description: dto.description }),
          ...(dto.numberPrefix === undefined
            ? {}
            : { numberPrefix: dto.numberPrefix }),
          ...(dto.primaryColor === undefined
            ? {}
            : { primaryColor: dto.primaryColor }),
          ...(dto.accentColor === undefined
            ? {}
            : { accentColor: dto.accentColor }),
          ...(dto.pricingStyle === undefined
            ? {}
            : { pricingStyle: dto.pricingStyle }),
          ...(content === null ? {} : { content: next }),
          ...Object.fromEntries(
            TEMPLATE_IMAGE_SLOTS.filter(
              (slot) => after[slot] !== before[slot],
            ).map((slot) => [SLOT_COLUMN[slot], after[slot]]),
          ),
        };
        await tx.quotationTemplate.update({
          where: { id },
          data,
          select: { id: true },
        });

        const was: Partial<QuotationTemplateValues> = {};
        const now: Partial<QuotationTemplateValues> = {};
        const note = <K extends keyof QuotationTemplateValues>(
          key: K,
          from: QuotationTemplateValues[K],
          to: QuotationTemplateValues[K],
        ): void => {
          if (JSON.stringify(from) === JSON.stringify(to)) return;
          was[key] = from;
          now[key] = to;
        };
        note('name', row.name, dto.name ?? row.name);
        note(
          'description',
          row.description,
          dto.description === undefined ? row.description : dto.description,
        );
        note(
          'numberPrefix',
          row.numberPrefix,
          dto.numberPrefix === undefined ? row.numberPrefix : dto.numberPrefix,
        );
        note(
          'primaryColor',
          row.primaryColor,
          dto.primaryColor ?? row.primaryColor,
        );
        note(
          'accentColor',
          row.accentColor,
          dto.accentColor ?? row.accentColor,
        );
        note(
          'pricingStyle',
          row.pricingStyle,
          dto.pricingStyle ?? row.pricingStyle,
        );
        note('images', imagesAudit(before), imagesAudit(after));
        const changed = changedSections(current, next);
        if (changed.length > 0) now.changedSections = changed;
        if (Object.keys(now).length > 0) {
          await this.audit.record(tx, user, [
            {
              action: 'quotationtemplate.updated',
              entityId: id,
              before: was,
              after: now,
            },
          ]);
        }
        return this.detailWithin(tx, user.companyId, id);
      });
      this.logger.log(
        `[quotation-templates:update] actor=${user.id} template=${id}`,
      );
      return detail;
    } catch (error) {
      throw this.fail('update', error, MSG_SAVE_FAILED);
    }
  }

  private wantedImages(
    images: TemplateImagesDto,
  ): Partial<Record<TemplateImageSlot, string | null>> {
    const out: Partial<Record<TemplateImageSlot, string | null>> = {};
    for (const slot of TEMPLATE_IMAGE_SLOTS) {
      const value = images[slot];
      if (value !== undefined) out[slot] = value;
    }
    return out;
  }

  async makeDefault(
    user: AuthUser,
    id: string,
  ): Promise<QuotationTemplateDetail> {
    try {
      const detail = await this.write(async (tx) => {
        // Every template row of the company, in id order, then the flag moves.
        await tx.$queryRaw`
          SELECT "id" FROM "QuotationTemplate"
          WHERE "companyId" = ${user.companyId}::uuid ORDER BY "id" FOR UPDATE`;
        const rows = await tx.quotationTemplate.findMany({
          where: {
            companyId: user.companyId,
            OR: [{ id }, { isDefault: true }],
          },
          select: { id: true, isDefault: true, archivedAt: true },
        });
        const target = rows.find((row) => row.id === id);
        if (target === undefined) throw new NotFoundException(MSG_NOT_FOUND);
        if (target.archivedAt !== null)
          throw new ConflictException(MSG_ARCHIVED);
        if (target.isDefault) return this.detailWithin(tx, user.companyId, id);
        const previous = rows.find((row) => row.isDefault) ?? null;
        // The partial unique index allows only this order: unset, then set.
        if (previous !== null) {
          await tx.quotationTemplate.update({
            where: { id: previous.id },
            data: { isDefault: false },
            select: { id: true },
          });
        }
        await tx.quotationTemplate.update({
          where: { id },
          data: { isDefault: true },
          select: { id: true },
        });
        await this.audit.record(tx, user, [
          {
            action: 'quotationtemplate.made_default',
            entityId: id,
            before: { previousDefaultId: previous?.id ?? null },
          },
        ]);
        return this.detailWithin(tx, user.companyId, id);
      });
      this.logger.log(
        `[quotation-templates:makeDefault] actor=${user.id} template=${id}`,
      );
      return detail;
    } catch (error) {
      throw this.fail('makeDefault', error, MSG_SAVE_FAILED);
    }
  }

  async archive(user: AuthUser, id: string): Promise<QuotationTemplateDetail> {
    return this.toggleArchive(user, id, true);
  }

  async unarchive(
    user: AuthUser,
    id: string,
  ): Promise<QuotationTemplateDetail> {
    return this.toggleArchive(user, id, false);
  }

  private async toggleArchive(
    user: AuthUser,
    id: string,
    archive: boolean,
  ): Promise<QuotationTemplateDetail> {
    try {
      const detail = await this.write(async (tx) => {
        await lockTemplates(tx, user.companyId);
        const row = await this.lockOne(tx, user.companyId, id);
        if (archive) {
          if (row.isDefault) throw new ConflictException(MSG_ARCHIVE_DEFAULT);
          if (row.archivedAt !== null)
            return this.detailWithin(tx, user.companyId, id);
          await tx.quotationTemplate.update({
            where: { id },
            data: { archivedAt: new Date() },
            select: { id: true },
          });
          await this.audit.record(tx, user, [
            { action: 'quotationtemplate.archived', entityId: id },
          ]);
        } else {
          if (row.archivedAt === null)
            return this.detailWithin(tx, user.companyId, id);
          await this.assertRoom(tx, user.companyId);
          await tx.quotationTemplate.update({
            where: { id },
            data: { archivedAt: null },
            select: { id: true },
          });
          await this.audit.record(tx, user, [
            { action: 'quotationtemplate.unarchived', entityId: id },
          ]);
        }
        return this.detailWithin(tx, user.companyId, id);
      });
      this.logger.log(
        `[quotation-templates:${archive ? 'archive' : 'unarchive'}] actor=${user.id} template=${id}`,
      );
      return detail;
    } catch (error) {
      throw this.fail(
        archive ? 'archive' : 'unarchive',
        error,
        MSG_SAVE_FAILED,
      );
    }
  }

  // --- standard templates and the default ------------------------------------------------

  /**
   * Inserts the two standard templates when the company has no template at
   * all, so creating a quotation never fails for want of one. Takes the
   * company lock; safe to call twice.
   */
  async ensureDefault(
    tx: Prisma.TransactionClient,
    companyId: string,
  ): Promise<void> {
    if ((await tx.quotationTemplate.count({ where: { companyId } })) > 0) {
      return;
    }
    await lockTemplates(tx, companyId);
    const existing = await tx.quotationTemplate.count({ where: { companyId } });
    if (existing > 0) return;
    for (const template of STANDARD_TEMPLATES) {
      await tx.quotationTemplate.create({
        data: {
          companyId,
          name: template.name,
          normalizedName: normalizeName(template.name),
          description: template.description,
          isDefault: template.isDefault,
          numberPrefix: template.numberPrefix,
          primaryColor: template.primaryColor,
          accentColor: template.accentColor,
          pricingStyle: template.pricingStyle,
          content: withFreshIds(template.content),
          createdById: null,
        },
        select: { id: true },
      });
    }
  }

  /**
   * The look a proforma borrows when it has no accepted quotation (plan 20,
   * 5.6): the colours, pricing style and the watermark, footer strip and QR
   * images of the company's default template. A read only: with no template
   * at all it answers with the standard default's colours and no images.
   */
  async defaultLook(
    db: Pick<Prisma.TransactionClient, 'quotationTemplate'>,
    companyId: string,
  ): Promise<DocumentLook> {
    const row =
      (await db.quotationTemplate.findFirst({
        where: { companyId, isDefault: true, archivedAt: null },
        select: FULL,
      })) ??
      (await db.quotationTemplate.findFirst({
        where: { companyId, archivedAt: null },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        select: FULL,
      }));
    if (row !== null) {
      return {
        theme: {
          primaryColor: row.primaryColor,
          accentColor: row.accentColor,
          pricingStyle: row.pricingStyle,
        },
        images: {
          watermark: row.watermarkImageId,
          footerStrip: row.footerStripImageId,
          qrCode: row.qrCodeImageId,
        },
      };
    }
    const standard =
      STANDARD_TEMPLATES.find((template) => template.isDefault) ??
      STANDARD_TEMPLATES[0];
    return {
      theme: {
        primaryColor: standard?.primaryColor ?? '#1F4E79',
        accentColor: standard?.accentColor ?? '#2E75B6',
        pricingStyle: standard?.pricingStyle ?? 'DETAILED',
      },
      images: { watermark: null, footerStrip: null, qrCode: null },
    };
  }

  // --- the snapshot a quotation takes -------------------------------------------------------

  /**
   * The copy a quotation keeps of a template (plan 19a, 5.5): meta, fields,
   * sections, packages for the quotation's interval and currency, and the image
   * slots. `templateId` null means the default template. The template row and
   * its images are share-locked. 400 "Choose an active template" when it is
   * missing, another company's or archived.
   */
  async snapshotFor(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    templateId: string | null,
    facts: {
      billingInterval: BillingInterval;
      currency: string;
      keepFields: {
        serviceTitle: string | null;
        contractPeriod: string | null;
      } | null;
    },
  ): Promise<{
    templateId: string;
    numberPrefix: string | null;
    content: QuotationContent;
    images: Record<TemplateImageSlot, string | null>;
  }> {
    const companyId = user.companyId;
    if (templateId === null) await this.ensureDefault(tx, companyId);
    const found = await tx.quotationTemplate.findFirst({
      where:
        templateId === null
          ? { companyId, isDefault: true, archivedAt: null }
          : { id: templateId, companyId, archivedAt: null },
      select: { id: true },
    });
    if (found === null) {
      throw new BadRequestException({
        message: MSG_CHOOSE,
        fieldErrors: { templateId: [MSG_CHOOSE] },
      });
    }
    await tx.$queryRaw`SELECT "id" FROM "QuotationTemplate" WHERE "id" = ${found.id}::uuid FOR SHARE`;
    const row = await tx.quotationTemplate.findFirst({
      where: { id: found.id, companyId, archivedAt: null },
      select: FULL,
    });
    if (row === null) {
      throw new BadRequestException({
        message: MSG_CHOOSE,
        fieldErrors: { templateId: [MSG_CHOOSE] },
      });
    }
    const images = slotIds(row);
    await this.branding.lockSlots(tx, companyId, images);
    const content = contentOf(row.id, row.content);
    const packages = await this.packagesFor(
      tx,
      companyId,
      content,
      facts.billingInterval,
      facts.currency,
    );
    const snapshot: SnapshotTemplate = {
      id: row.id,
      name: row.name,
      numberPrefix: row.numberPrefix,
      primaryColor: row.primaryColor,
      accentColor: row.accentColor,
      pricingStyle: row.pricingStyle,
      content,
    };
    return {
      templateId: row.id,
      numberPrefix: row.numberPrefix,
      content: buildQuotationContent(snapshot, packages, facts.keepFields),
      images,
    };
  }

  /** The same content with its packages priced again (interval or currency changed, or send). */
  async refreshPackages(
    tx: Pick<Prisma.TransactionClient, 'servicePackage'>,
    companyId: string,
    content: QuotationContent,
    billingInterval: BillingInterval,
    currency: string,
  ): Promise<QuotationContent> {
    const packages = await this.packagesFor(
      tx,
      companyId,
      { sections: content.sections },
      billingInterval,
      currency,
    );
    return withPackages(content, packages);
  }

  private async packagesFor(
    tx: Pick<Prisma.TransactionClient, 'servicePackage'>,
    companyId: string,
    content: {
      sections: readonly { id: string; kind: string; packageIds: string[] }[];
    },
    interval: BillingInterval,
    currency: string,
  ): Promise<Map<string, PackageSnapshot[]>> {
    const out = new Map<string, PackageSnapshot[]>();
    for (const section of content.sections) {
      if (section.kind !== 'PACKAGES') continue;
      out.set(
        section.id,
        await this.catalog.packageSnapshots(
          tx,
          companyId,
          section.packageIds,
          interval,
          currency,
        ),
      );
    }
    return out;
  }

  // --- preview ----------------------------------------------------------------------

  /**
   * A real PDF with sample data from the posted, unsaved values. Nothing is
   * stored or audited; no transaction is open while Chromium works.
   */
  async preview(
    user: AuthUser,
    dto: PreviewQuotationTemplateDto,
  ): Promise<Buffer> {
    const companyId = user.companyId;
    try {
      const parsed = parseTemplateContent(dto.content);
      if (!parsed.ok) throw issuesError(parsed.issues);
      const content = parsed.value;
      const wanted = this.wantedImages(dto.images);
      await this.branding.lockSlots(this.prisma, companyId, wanted);

      const [profile, setting, currencies, rate, logoId] = await Promise.all([
        this.settings.companyProfile(companyId),
        this.settings.quotationSettings(companyId),
        this.settings.currencies(companyId),
        this.settings.vatRate(companyId),
        this.settings.currentLogoImageId(companyId),
      ]);
      const currency = currencies.default;
      const billingInterval: BillingInterval = 'MONTHLY';
      const totals = quotationTotals(
        SAMPLE_LINES.map((line) => ({
          quantity: line.quantity,
          unitPrice: line.unitPrice,
          vatMode: 'ADDED' as const,
          discount: '0',
        })),
        rate,
        currency,
      );
      const now = new Date();
      const today = companyDay(now, user.company.timezone);
      const period = periodOf(now, user.company.timezone, setting.resetEvery);
      const value = await peekNumberValue(this.prisma, companyId, period);
      const number = formatNumber(
        {
          pattern: setting.numberPattern,
          prefix: dto.numberPrefix ?? setting.prefix,
          digits: setting.sequenceDigits,
        },
        today,
        value,
      );
      const packages = await this.packagesFor(
        this.prisma,
        companyId,
        content,
        billingInterval,
        currency,
      );
      const sections = content.sections.map((section) => ({
        ...section,
        ...(section.kind === 'PACKAGES'
          ? { packages: packages.get(section.id) ?? [] }
          : {}),
      }));
      const images = {
        logo: logoId,
        cover: wanted.cover ?? null,
        watermark: wanted.watermark ?? null,
        clientLogos: wanted.clientLogos ?? null,
        footerStrip: wanted.footerStrip ?? null,
        qrCode: wanted.qrCode ?? null,
      };
      const lines = SAMPLE_LINES.map((line, i) => {
        const worked = totals.lines[i];
        if (worked === undefined) throw new Error('Line totals missing');
        return {
          name: line.name,
          description: line.description,
          includes: null,
          quantity: Number(line.quantity).toFixed(2),
          unitPrice: line.unitPrice,
          vatMode: 'ADDED' as const,
          discount: worked.discount,
          net: worked.net,
          vat: worked.vat,
          total: worked.total,
        };
      });
      const view: DocumentView = {
        label: 'QUOTATION',
        number,
        version: 1,
        issuedOn: today,
        validUntil: null,
        watermark: 'PREVIEW',
        currency,
        billingInterval,
        seller: { ...profile },
        client: { ...SAMPLE_CLIENT },
        theme: {
          primaryColor: dto.primaryColor,
          accentColor: dto.accentColor,
          pricingStyle: dto.pricingStyle,
        },
        cover: content.cover,
        fields: content.defaults,
        images,
        sections,
        lines,
        totals: {
          vatRate: totals.vatRate,
          subtotal: totals.subtotal,
          discountTotal: totals.discountTotal,
          vatAmount: totals.vatAmount,
          total: totals.total,
        },
      };
      const assets = await this.branding.assetsFor(
        companyId,
        Object.values(images),
      );
      this.logger.log(
        `[quotation-templates:preview] actor=${user.id} template=${dto.templateId ?? 'new'}`,
      );
      const { pdf } = await this.pdf.renderSalesDocument(view, assets);
      return pdf;
    } catch (error) {
      throw this.fail('preview', error, MSG_SAVE_FAILED);
    }
  }

  // --- helpers ---------------------------------------------------------------------

  private async assertRoom(
    tx: Prisma.TransactionClient,
    companyId: string,
  ): Promise<void> {
    const active = await tx.quotationTemplate.count({
      where: { companyId, archivedAt: null },
    });
    if (active >= QUOTATION_TEMPLATES_MAX)
      throw new ConflictException(MSG_TOO_MANY);
  }

  private async lockOne(
    tx: Prisma.TransactionClient,
    companyId: string,
    id: string,
  ): Promise<FullRow> {
    await tx.$queryRaw`
      SELECT "id" FROM "QuotationTemplate"
      WHERE "id" = ${id}::uuid AND "companyId" = ${companyId}::uuid FOR UPDATE`;
    const row = await tx.quotationTemplate.findFirst({
      where: { id, companyId },
      select: FULL,
    });
    if (row === null) throw new NotFoundException(MSG_NOT_FOUND);
    return row;
  }

  private async detailWithin(
    db: Pick<Prisma.TransactionClient, 'quotationTemplate' | 'brandImage'>,
    companyId: string,
    id: string,
  ): Promise<QuotationTemplateDetail> {
    const row = await db.quotationTemplate.findFirst({
      where: { id, companyId },
      select: FULL,
    });
    if (row === null) throw new NotFoundException(MSG_NOT_FOUND);
    const ids = slotIds(row);
    const refs = await this.branding.refs(
      db,
      companyId,
      Object.values(ids).filter((value): value is string => value !== null),
    );
    const pick = (slot: TemplateImageSlot): BrandImageRef | null => {
      const imageId = ids[slot];
      return imageId === null ? null : (refs.get(imageId) ?? null);
    };
    const archived = row.archivedAt !== null;
    return {
      ...this.toListItem(row),
      numberPrefix: row.numberPrefix,
      pricingStyle: row.pricingStyle,
      content: contentOf(row.id, row.content),
      images: {
        cover: pick('cover'),
        watermark: pick('watermark'),
        clientLogos: pick('clientLogos'),
        footerStrip: pick('footerStrip'),
        qrCode: pick('qrCode'),
      },
      createdAt: row.createdAt.toISOString(),
      actions: {
        archive: !archived && !row.isDefault,
        unarchive: archived,
        makeDefault: !archived && !row.isDefault,
      },
    };
  }

  private toListItem(row: ListRow): QuotationTemplateListItem {
    const parsed = parseTemplateContent(row.content);
    return {
      id: row.id,
      name: row.name,
      description: row.description,
      isDefault: row.isDefault,
      archived: row.archivedAt !== null,
      primaryColor: row.primaryColor,
      accentColor: row.accentColor,
      enabledSections: parsed.ok
        ? parsed.value.sections.filter((s) => s.enabled).length
        : 0,
      usage: { quotations: row._count.quotations },
      updatedAt: row.updatedAt.toISOString(),
    };
  }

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
    if (hasCode(error, 'P2002')) {
      const targets = p2002Targets(error).join(',');
      if (targets.includes('one_default'))
        return new ConflictException(MSG_BUSY);
      return new ConflictException(MSG_NAME_TAKEN);
    }
    if (isDeadlock(error)) return new ConflictException(MSG_BUSY);
    this.logger.error(
      `[quotation-templates:${method}] ${describeError(error)}`,
    );
    return new InternalServerErrorException(fallbackMessage);
  }
}
