import {
  BadRequestException,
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
import { randomUUID } from 'node:crypto';
import { diffFields } from '../audit/audit-diff';
import { AuditService } from '../audit/audit.service';
import { AUDIT_FIELD_ALLOW_LIST } from '../audit/audit.types';
import {
  COMPANY_LOGO_MAX_BYTES,
  COMPANY_LOGO_MAX_PIXELS,
  DEFAULT_TX_OPTIONS,
} from '../common/constants';
import { detectFileType } from '../common/file-type';
import { imageSize } from '../common/image-size';
import { fieldError } from '../common/errors/field-error';
import { normalizePhone } from '../common/normalize/phone';
import { PdfService } from '../pdf/pdf.service';
import { FileCleanupService } from '../storage/file-cleanup.service';
import { settleFailedUpload } from '../storage/settle-upload';
import {
  STORAGE_PROVIDER,
  StorageFileMissingError,
  type StorageProvider,
} from '../storage/storage.types';
import { StoredContentRegistry } from '../storage/stored-content.registry';
import { hasCode, isDeadlock, lockCompany } from '../common/db-helpers';
import {
  describeError,
  describeStorageError,
} from '../common/errors/describe-error';
import type { AuthUser } from '../common/types/auth-user';
import type { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  DEFAULT_CURRENCY_SETTING,
  addCurrency,
  availableCurrencies,
  makeDefault,
  parseCurrencySetting,
  turnOff,
  type CurrencyChange,
  type CurrencyOptions,
} from './currencies';
import {
  DEFAULT_FOLLOW_UP_PLAN,
  copyOfPlanSetting,
  parseFollowUpPlanSetting,
  type FollowUpPlanSetting,
} from './follow-up-plan';
import { DEFAULT_VAT_RATE, parseVatSetting } from './vat';
import {
  NO_BRANDING,
  parseBrandingSetting,
  type BrandingSetting,
  type LogoValue,
} from './branding';
import {
  defaultCompanyProfile,
  parseCompanyProfile,
  type CompanyProfile,
} from './company-profile';
import {
  DEFAULT_QUOTATION_SETTINGS,
  copyOfQuotationSettings,
  parseQuotationSettings,
  type QuotationSetting,
} from './quotation-settings';
import type { CompanySettingsDto } from './dto/company-settings.dto';
import type { QuotationSettingsDto } from './dto/quotation-settings.dto';
import type { FollowUpPlanDto } from './dto/follow-up-plan.dto';
import type {
  CompanySettings,
  CurrencySettings,
  FollowUpPlanSettings,
  LogoDownload,
  LogoInfo,
  QuotationSettingsRead,
  UploadedLogoFile,
} from './settings.types';

const KEY = 'CURRENCY';
const PLAN_KEY = 'FOLLOW_UP_PLAN';
const VAT_KEY = 'VAT';
const QUOTATIONS_KEY = 'QUOTATIONS';
const PROFILE_KEY = 'COMPANY_PROFILE';
const BRANDING_KEY = 'COMPANY_BRANDING';
const MSG_QUOTATIONS_LOAD_FAILED = 'Failed to load the quotation settings';
const MSG_QUOTATIONS_SAVE_FAILED = 'Failed to save the quotation settings';
const MSG_COMPANY_LOAD_FAILED = 'Failed to load the company settings';
const MSG_COMPANY_SAVE_FAILED = 'Failed to save the company settings';
const MSG_SETTINGS_CHANGED =
  'These settings were just changed. Reload and try again';
const MSG_BAD_PHONE = 'Enter a valid phone number';
const MSG_BAD_RATE = 'Enter a rate from 0 to 100';
const MSG_LOGO_NO_FILE = 'Choose an image';
const MSG_LOGO_TYPE = 'Use a PNG or JPEG image';
const MSG_LOGO_UNUSABLE =
  "This image can't be used. Save it as a standard PNG or JPEG, at most 4000 pixels wide";
const MSG_LOGO_TOO_LARGE = 'The logo must be 1 MB or smaller';
const MSG_LOGO_NOT_SAVED = 'The logo could not be saved. Try again';
const MSG_NO_LOGO = 'No logo';
const MSG_VAT_LOAD_FAILED = 'Failed to load the VAT rate';
const MSG_PLAN_LOAD_FAILED = 'Failed to load the follow-up settings';
const MSG_PLAN_SAVE_FAILED = 'Failed to save the follow-up settings';
const MSG_PLAN_CHANGED =
  'These settings were just changed. Reload and try again';
const MSG_PLAN_INVALID = 'Check the follow-up plan and try again';
const MSG_LOAD_FAILED = 'Failed to load currencies';
const MSG_SAVE_FAILED = 'Failed to save currencies';
const MSG_ADD_FIRST = 'Add this currency first';
const MSG_IS_DEFAULT =
  'This is the default currency. Make another one the default first';
const MSG_BUSY = 'This is being changed right now. Try again';
const UPDATE_FIELDS = AUDIT_FIELD_ALLOW_LIST['setting.updated'] ?? [];

type SettingsDb = Pick<Prisma.TransactionClient, 'setting'>;

function copyOf(setting: Readonly<CurrencyOptions>): CurrencyOptions {
  return { default: setting.default, active: [...setting.active] };
}

function logoInfo(logo: LogoValue): LogoInfo {
  return {
    contentType: logo.contentType,
    byteSize: logo.byteSize,
    width: logo.width,
    height: logo.height,
    uploadedAt: logo.uploadedAt,
  };
}

/** The logo as an audit row shows it: never the storage key or the file name. */
function auditLogo(logo: LogoValue): {
  contentType: string;
  byteSize: number;
  width: number;
  height: number;
} {
  return {
    contentType: logo.contentType,
    byteSize: logo.byteSize,
    width: logo.width,
    height: logo.height,
  };
}

function toSettings(setting: CurrencyOptions): CurrencySettings {
  return { ...setting, available: availableCurrencies(setting.active) };
}

/** The only reader and writer of the company settings (plan 5.2a). */
@Injectable()
export class SettingsService implements OnModuleInit {
  private readonly logger = new Logger(SettingsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly pdf: PdfService,
    private readonly cleanup: FileCleanupService,
    private readonly stored: StoredContentRegistry,
    @Inject(STORAGE_PROVIDER) private readonly storage: StorageProvider,
  ) {}

  /** The clean-up job keeps the content of the stored logo (plan 19, 5.12). */
  onModuleInit(): void {
    this.stored.register({
      key: 'company-logo',
      isUsed: async (storageKey) => {
        const rows = await this.prisma.setting.findMany({
          where: { key: BRANDING_KEY },
          select: { value: true },
        });
        return rows.some(
          (row) =>
            parseBrandingSetting(row.value)?.logo?.storageKey === storageKey,
        );
      },
    });
  }

  /**
   * The CURRENCY setting of a company. A missing row gives the built-in
   * default; an invalid value is never repaired or ignored: it is a 500 that
   * names the key and company in the log.
   */
  async currencies(
    companyId: string,
    db: SettingsDb = this.prisma,
  ): Promise<CurrencyOptions> {
    const row = await db.setting.findUnique({
      where: { companyId_key: { companyId, key: KEY } },
      select: { value: true },
    });
    return this.parse(companyId, row);
  }

  /** Codes only, so DEALS view is enough. */
  async options(user: AuthUser): Promise<CurrencyOptions> {
    try {
      return await this.currencies(user.companyId);
    } catch (error) {
      throw this.fail('options', error, MSG_LOAD_FAILED);
    }
  }

  async get(user: AuthUser): Promise<CurrencySettings> {
    try {
      return toSettings(await this.currencies(user.companyId));
    } catch (error) {
      throw this.fail('get', error, MSG_LOAD_FAILED);
    }
  }

  add(user: AuthUser, code: string): Promise<CurrencySettings> {
    return this.change(user, 'add', (setting) => addCurrency(setting, code));
  }

  setDefault(user: AuthUser, code: string): Promise<CurrencySettings> {
    return this.change(user, 'setDefault', (setting) =>
      makeDefault(setting, code),
    );
  }

  remove(user: AuthUser, code: string): Promise<CurrencySettings> {
    return this.change(user, 'remove', (setting) => turnOff(setting, code));
  }

  /**
   * The VAT rate of a company as a percent string (`"5.00"`). A missing row
   * gives the default; a value that does not parse is a 500 that names the
   * key and company in the log.
   */
  async vatRate(
    companyId: string,
    db: SettingsDb = this.prisma,
  ): Promise<string> {
    const row = await db.setting.findUnique({
      where: { companyId_key: { companyId, key: VAT_KEY } },
      select: { value: true },
    });
    if (row === null) return DEFAULT_VAT_RATE;
    const parsed = parseVatSetting(row.value);
    if (parsed === null) {
      this.logger.error(
        `[settings:vatRate] invalid value key=${VAT_KEY} company=${companyId}`,
      );
      throw new InternalServerErrorException(MSG_VAT_LOAD_FAILED);
    }
    return parsed.rate;
  }

  // --- follow-up plan (plan 15, 5.4) -----------------------------------------

  /**
   * The FOLLOW_UP_PLAN setting. A missing row gives the default; a value that
   * does not parse is a 500 that names the key and company in the log. The plan
   * service catches that and starts no plan.
   */
  async followUpPlan(
    companyId: string,
    db: SettingsDb = this.prisma,
  ): Promise<FollowUpPlanSetting> {
    const row = await db.setting.findUnique({
      where: { companyId_key: { companyId, key: PLAN_KEY } },
      select: { value: true },
    });
    if (row === null) return copyOfPlanSetting(DEFAULT_FOLLOW_UP_PLAN);
    const parsed = parseFollowUpPlanSetting(row.value);
    if (parsed === null) {
      this.logger.error(
        `[settings:followUpPlan] invalid value key=${PLAN_KEY} company=${companyId}`,
      );
      throw new InternalServerErrorException(MSG_PLAN_LOAD_FAILED);
    }
    return parsed;
  }

  async getFollowUpPlan(user: AuthUser): Promise<FollowUpPlanSettings> {
    try {
      const row = await this.prisma.setting.findUnique({
        where: { companyId_key: { companyId: user.companyId, key: PLAN_KEY } },
        select: { updatedAt: true },
      });
      const setting = await this.followUpPlan(user.companyId);
      return { ...setting, updatedAt: row?.updatedAt.toISOString() ?? null };
    } catch (error) {
      throw this.fail('getFollowUpPlan', error, MSG_PLAN_LOAD_FAILED);
    }
  }

  async saveFollowUpPlan(
    user: AuthUser,
    dto: FollowUpPlanDto,
  ): Promise<FollowUpPlanSettings> {
    const run = (tx: Prisma.TransactionClient): Promise<FollowUpPlanSettings> =>
      this.saveFollowUpPlanWithin(tx, user, dto);
    try {
      try {
        return await this.prisma.$transaction(run, DEFAULT_TX_OPTIONS);
      } catch (error) {
        if (!isDeadlock(error)) throw error;
        return await this.prisma.$transaction(run, DEFAULT_TX_OPTIONS);
      }
    } catch (error) {
      throw this.fail('saveFollowUpPlan', error, MSG_PLAN_SAVE_FAILED);
    }
  }

  private async saveFollowUpPlanWithin(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    dto: FollowUpPlanDto,
  ): Promise<FollowUpPlanSettings> {
    await lockCompany(tx, `${user.companyId}:settings`);
    const row = await tx.setting.findUnique({
      where: { companyId_key: { companyId: user.companyId, key: PLAN_KEY } },
      select: { id: true, value: true, updatedAt: true },
    });
    const stamp = row?.updatedAt.toISOString() ?? null;
    if ((dto.updatedAt ?? null) !== stamp) {
      throw new ConflictException(MSG_PLAN_CHANGED);
    }
    // A stored value that does not parse can still be replaced from the page.
    const current =
      row === null
        ? copyOfPlanSetting(DEFAULT_FOLLOW_UP_PLAN)
        : (parseFollowUpPlanSetting(row.value) ??
          copyOfPlanSetting(DEFAULT_FOLLOW_UP_PLAN));
    const next = parseFollowUpPlanSetting({
      enabled: dto.enabled,
      startStatuses: dto.startStatuses,
      daysOff: dto.daysOff,
      steps: dto.steps.map(({ day, type, title }) => ({ day, type, title })),
    });
    if (next === null) throw new BadRequestException(MSG_PLAN_INVALID);
    if (JSON.stringify(next) === JSON.stringify(current) && row !== null) {
      return { ...next, updatedAt: stamp };
    }
    const saved = await tx.setting.upsert({
      where: { companyId_key: { companyId: user.companyId, key: PLAN_KEY } },
      create: { companyId: user.companyId, key: PLAN_KEY, value: next },
      update: { value: next },
      select: { id: true, updatedAt: true },
    });
    // Titles are the admin's own words and stay out of the log.
    const summary = (
      setting: FollowUpPlanSetting,
    ): Record<string, unknown> => ({
      followUpPlanEnabled: setting.enabled,
      followUpStartStatuses: setting.startStatuses,
      followUpDaysOff: setting.daysOff.map(String),
      followUpSteps: setting.steps.map(({ day, type }) => `${day}:${type}`),
    });
    const diff = diffFields(UPDATE_FIELDS, summary(current), summary(next));
    if (diff) {
      await this.audit.record(tx, user, [
        { action: 'setting.updated', entityId: saved.id, ...diff },
      ]);
    }
    this.logger.log(
      `[settings:followUpPlan] actor=${user.id} setting=${saved.id} changes=${Object.keys(diff?.after ?? {}).join(',')}`,
    );
    return { ...next, updatedAt: saved.updatedAt.toISOString() };
  }

  // --- quotation settings (plan 19, section 3) -----------------------------------

  /** The QUOTATIONS setting. Missing row: the defaults. Invalid value: 500, logged. */
  async quotationSettings(
    companyId: string,
    db: SettingsDb = this.prisma,
  ): Promise<QuotationSetting> {
    const row = await db.setting.findUnique({
      where: { companyId_key: { companyId, key: QUOTATIONS_KEY } },
      select: { value: true },
    });
    if (row === null) {
      return copyOfQuotationSettings(DEFAULT_QUOTATION_SETTINGS);
    }
    const parsed = parseQuotationSettings(row.value);
    if (parsed === null) {
      this.logger.error(
        `[settings:quotationSettings] invalid value key=${QUOTATIONS_KEY} company=${companyId}`,
      );
      throw new InternalServerErrorException(MSG_QUOTATIONS_LOAD_FAILED);
    }
    return parsed;
  }

  async getQuotationSettings(user: AuthUser): Promise<QuotationSettingsRead> {
    try {
      const row = await this.prisma.setting.findUnique({
        where: {
          companyId_key: { companyId: user.companyId, key: QUOTATIONS_KEY },
        },
        select: { updatedAt: true },
      });
      const setting = await this.quotationSettings(user.companyId);
      return { ...setting, updatedAt: row?.updatedAt.toISOString() ?? null };
    } catch (error) {
      throw this.fail(
        'getQuotationSettings',
        error,
        MSG_QUOTATIONS_LOAD_FAILED,
      );
    }
  }

  async saveQuotationSettings(
    user: AuthUser,
    dto: QuotationSettingsDto,
  ): Promise<QuotationSettingsRead> {
    const next = parseQuotationSettings({
      prefix: dto.prefix,
      validityDays: dto.validityDays,
      terms: dto.terms ?? null,
      emailSubject: dto.emailSubject,
      emailMessage: dto.emailMessage,
    });
    if (next === null) {
      throw new BadRequestException('Check the quotation settings');
    }
    try {
      return await this.inTransaction((tx) =>
        this.saveQuotationSettingsWithin(tx, user, dto.updatedAt ?? null, next),
      );
    } catch (error) {
      throw this.fail(
        'saveQuotationSettings',
        error,
        MSG_QUOTATIONS_SAVE_FAILED,
      );
    }
  }

  private async saveQuotationSettingsWithin(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    expected: string | null,
    next: QuotationSetting,
  ): Promise<QuotationSettingsRead> {
    await lockCompany(tx, `${user.companyId}:settings`);
    const row = await tx.setting.findUnique({
      where: {
        companyId_key: { companyId: user.companyId, key: QUOTATIONS_KEY },
      },
      select: { id: true, value: true, updatedAt: true },
    });
    const stamp = row?.updatedAt.toISOString() ?? null;
    if (expected !== stamp) throw new ConflictException(MSG_SETTINGS_CHANGED);
    // A stored value that does not parse can still be replaced from the page.
    const current =
      row === null
        ? copyOfQuotationSettings(DEFAULT_QUOTATION_SETTINGS)
        : (parseQuotationSettings(row.value) ??
          copyOfQuotationSettings(DEFAULT_QUOTATION_SETTINGS));
    if (row !== null && JSON.stringify(current) === JSON.stringify(next)) {
      return { ...next, updatedAt: stamp };
    }
    const saved = await tx.setting.upsert({
      where: {
        companyId_key: { companyId: user.companyId, key: QUOTATIONS_KEY },
      },
      create: { companyId: user.companyId, key: QUOTATIONS_KEY, value: next },
      update: { value: next },
      select: { id: true, updatedAt: true },
    });
    const summary = (setting: QuotationSetting): Record<string, unknown> => ({
      prefix: setting.prefix,
      validityDays: String(setting.validityDays),
      terms: setting.terms,
      emailSubject: setting.emailSubject,
      emailMessage: setting.emailMessage,
    });
    const diff = diffFields(UPDATE_FIELDS, summary(current), summary(next));
    if (diff) {
      await this.audit.record(tx, user, [
        { action: 'setting.updated', entityId: saved.id, ...diff },
      ]);
    }
    this.logger.log(
      `[settings:quotationSettings] actor=${user.id} setting=${saved.id} changes=${Object.keys(diff?.after ?? {}).join(',')}`,
    );
    return { ...next, updatedAt: saved.updatedAt.toISOString() };
  }

  // --- company profile, VAT rate and logo (plan 19, 4.1 and 5.12) --------------

  /**
   * What is printed at the top of a document. The legal name falls back to the
   * company's own name when no profile was saved; a value that does not parse
   * is a 500 that names the key and company in the log.
   */
  async companyProfile(
    companyId: string,
    db: Pick<Prisma.TransactionClient, 'setting' | 'company'> = this.prisma,
  ): Promise<CompanyProfile> {
    const [row, company] = await Promise.all([
      db.setting.findUnique({
        where: { companyId_key: { companyId, key: PROFILE_KEY } },
        select: { value: true },
      }),
      db.company.findUnique({
        where: { id: companyId },
        select: { name: true },
      }),
    ]);
    if (row === null) return defaultCompanyProfile(company?.name ?? '');
    const parsed = parseCompanyProfile(row.value);
    if (parsed === null) {
      this.logger.error(
        `[settings:companyProfile] invalid value key=${PROFILE_KEY} company=${companyId}`,
      );
      throw new InternalServerErrorException(MSG_COMPANY_LOAD_FAILED);
    }
    return parsed;
  }

  /** The stored branding. Missing row: no logo. Invalid value: 500, logged. */
  private async branding(
    companyId: string,
    db: SettingsDb = this.prisma,
  ): Promise<BrandingSetting> {
    const row = await db.setting.findUnique({
      where: { companyId_key: { companyId, key: BRANDING_KEY } },
      select: { value: true },
    });
    if (row === null) return NO_BRANDING;
    const parsed = parseBrandingSetting(row.value);
    if (parsed === null) {
      this.logger.error(
        `[settings:branding] invalid value key=${BRANDING_KEY} company=${companyId}`,
      );
      throw new InternalServerErrorException(MSG_COMPANY_LOAD_FAILED);
    }
    return parsed;
  }

  async getCompanySettings(user: AuthUser): Promise<CompanySettings> {
    try {
      return await this.readCompanySettings(this.prisma, user.companyId);
    } catch (error) {
      throw this.fail('getCompanySettings', error, MSG_COMPANY_LOAD_FAILED);
    }
  }

  private async readCompanySettings(
    db: Prisma.TransactionClient | PrismaService,
    companyId: string,
  ): Promise<CompanySettings> {
    const [profile, vatRate, branding, stamps] = await Promise.all([
      this.companyProfile(companyId, db),
      this.vatRate(companyId, db),
      this.branding(companyId, db),
      db.setting.findMany({
        where: { companyId, key: { in: [PROFILE_KEY, VAT_KEY] } },
        select: { updatedAt: true },
      }),
    ]);
    const latest = stamps.reduce<Date | null>(
      (acc, { updatedAt }) =>
        acc === null || updatedAt > acc ? updatedAt : acc,
      null,
    );
    return {
      ...profile,
      vatRate,
      logo: branding.logo === null ? null : logoInfo(branding.logo),
      updatedAt: latest?.toISOString() ?? null,
    };
  }

  async saveCompanySettings(
    user: AuthUser,
    dto: CompanySettingsDto,
  ): Promise<CompanySettings> {
    let phone: string | null = null;
    if (dto.phone !== undefined && dto.phone !== null) {
      const result = normalizePhone(dto.phone);
      if (!result.valid) throw fieldError('phone', MSG_BAD_PHONE);
      phone = result.e164;
    }
    const vat = parseVatSetting({ rate: dto.vatRate });
    if (vat === null) throw fieldError('vatRate', MSG_BAD_RATE);
    const profile = parseCompanyProfile({
      legalName: dto.legalName,
      addressLines: dto.addressLines,
      trn: dto.trn ?? null,
      phone,
      email: dto.email ?? null,
      website: dto.website ?? null,
    });
    if (profile === null) {
      throw new BadRequestException('Check the company details');
    }
    try {
      return await this.inTransaction((tx) =>
        this.saveCompanySettingsWithin(
          tx,
          user,
          dto.updatedAt ?? null,
          profile,
          vat.rate,
        ),
      );
    } catch (error) {
      throw this.fail('saveCompanySettings', error, MSG_COMPANY_SAVE_FAILED);
    }
  }

  private async saveCompanySettingsWithin(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    expected: string | null,
    profile: CompanyProfile,
    rate: string,
  ): Promise<CompanySettings> {
    const companyId = user.companyId;
    await lockCompany(tx, `${companyId}:settings`);
    const rows = await tx.setting.findMany({
      where: { companyId, key: { in: [PROFILE_KEY, VAT_KEY] } },
      select: { id: true, key: true, value: true, updatedAt: true },
    });
    const profileRow = rows.find((row) => row.key === PROFILE_KEY) ?? null;
    const vatRow = rows.find((row) => row.key === VAT_KEY) ?? null;
    const latest = rows.reduce<Date | null>(
      (acc, { updatedAt }) =>
        acc === null || updatedAt > acc ? updatedAt : acc,
      null,
    );
    if ((latest?.toISOString() ?? null) !== expected) {
      throw new ConflictException(MSG_SETTINGS_CHANGED);
    }
    const company = await tx.company.findUnique({
      where: { id: companyId },
      select: { name: true },
    });
    // A stored value that does not parse can still be replaced from the page.
    const currentProfile =
      (profileRow === null ? null : parseCompanyProfile(profileRow.value)) ??
      defaultCompanyProfile(company?.name ?? '');
    const currentRate =
      (vatRow === null ? null : parseVatSetting(vatRow.value)?.rate) ??
      DEFAULT_VAT_RATE;

    const profileSummary = (
      value: CompanyProfile,
    ): Record<string, unknown> => ({
      legalName: value.legalName,
      addressLines: value.addressLines,
      trn: value.trn,
      phone: value.phone,
      email: value.email,
      website: value.website,
    });
    const profileDiff = diffFields(
      UPDATE_FIELDS,
      profileSummary(currentProfile),
      profileSummary(profile),
    );
    if (profileDiff !== null || profileRow === null) {
      const saved = await tx.setting.upsert({
        where: { companyId_key: { companyId, key: PROFILE_KEY } },
        create: { companyId, key: PROFILE_KEY, value: profile },
        update: { value: profile },
        select: { id: true },
      });
      if (profileDiff !== null) {
        await this.audit.record(tx, user, [
          { action: 'setting.updated', entityId: saved.id, ...profileDiff },
        ]);
      }
    }
    if (rate !== currentRate || vatRow === null) {
      const saved = await tx.setting.upsert({
        where: { companyId_key: { companyId, key: VAT_KEY } },
        create: { companyId, key: VAT_KEY, value: { rate } },
        update: { value: { rate } },
        select: { id: true },
      });
      const vatDiff = diffFields(
        UPDATE_FIELDS,
        { vatRate: currentRate },
        { vatRate: rate },
      );
      if (vatDiff !== null) {
        await this.audit.record(tx, user, [
          { action: 'setting.updated', entityId: saved.id, ...vatDiff },
        ]);
      }
    }
    this.logger.log(
      `[settings:companySettings] actor=${user.id} profile=${profileDiff === null ? 'same' : 'changed'} vat=${rate === currentRate ? 'same' : 'changed'}`,
    );
    return this.readCompanySettings(tx, companyId);
  }

  // --- the logo (plan 19, 5.12) ---------------------------------------------------

  /**
   * Upload and replace: every refusal happens before anything is stored, the
   * content is saved with no transaction open, and a failure after the
   * clean-up row exists settles it, as attachments do.
   */
  async uploadLogo(
    user: AuthUser,
    file: UploadedLogoFile | undefined,
  ): Promise<CompanySettings> {
    const companyId = user.companyId;
    // Set once the clean-up row exists: from then on a failure must settle it.
    let reserved: string | null = null;
    try {
      // 1. Size, real bytes, dimensions, then a trial draw.
      if (file === undefined || file.buffer.length === 0) {
        throw fieldError('file', MSG_LOGO_NO_FILE);
      }
      if (file.buffer.length > COMPANY_LOGO_MAX_BYTES) {
        throw new PayloadTooLargeException(MSG_LOGO_TOO_LARGE);
      }
      const detected = detectFileType(file.originalname, file.buffer);
      if (
        detected === null ||
        (detected.contentType !== 'image/png' &&
          detected.contentType !== 'image/jpeg')
      ) {
        throw fieldError('file', MSG_LOGO_TYPE);
      }
      const contentType = detected.contentType;
      const size = imageSize(file.buffer);
      if (
        size === null ||
        size.width > COMPANY_LOGO_MAX_PIXELS ||
        size.height > COMPANY_LOGO_MAX_PIXELS
      ) {
        throw fieldError('file', MSG_LOGO_UNUSABLE);
      }
      if (!(await this.pdf.checkLogo(file.buffer))) {
        throw fieldError('file', MSG_LOGO_UNUSABLE);
      }

      // 2. The database knows the content may go, until the setting is saved.
      const extension = contentType === 'image/png' ? 'png' : 'jpg';
      const storageKey = `branding/${companyId}/logo/${randomUUID()}.${extension}`;
      await this.cleanup.expect(storageKey);
      reserved = storageKey;

      // 3. Save the content. No transaction is open.
      try {
        await this.storage.save(storageKey, file.buffer, contentType);
      } catch (error) {
        this.logger.error(
          `[settings:uploadLogo] storage write failed company=${companyId}: ${describeStorageError(error)}`,
        );
        throw new InternalServerErrorException(MSG_LOGO_NOT_SAVED);
      }

      // 4. One transaction: the setting, the clean-up rows and the audit row.
      const value: LogoValue = {
        storageKey,
        contentType,
        byteSize: file.buffer.length,
        width: size.width,
        height: size.height,
        uploadedAt: new Date().toISOString(),
      };
      const saved = await this.inTransaction(async (tx) => {
        await lockCompany(tx, `${companyId}:settings`);
        const row = await tx.setting.findUnique({
          where: { companyId_key: { companyId, key: BRANDING_KEY } },
          select: { value: true },
        });
        const previous =
          row === null ? null : (parseBrandingSetting(row.value)?.logo ?? null);
        const written = await tx.setting.upsert({
          where: { companyId_key: { companyId, key: BRANDING_KEY } },
          create: { companyId, key: BRANDING_KEY, value: { logo: value } },
          update: { value: { logo: value } },
          select: { id: true },
        });
        if (!(await this.cleanup.settleWithin(tx, storageKey))) {
          // The job took it during a very slow upload: the content may be gone.
          throw new InternalServerErrorException(MSG_LOGO_NOT_SAVED);
        }
        if (previous !== null) {
          await this.cleanup.dueNowWithin(tx, previous.storageKey);
        }
        await this.audit.record(tx, user, [
          {
            action: 'setting.updated',
            entityId: written.id,
            before: { logo: previous === null ? null : auditLogo(previous) },
            after: { logo: auditLogo(value) },
          },
        ]);
        return this.readCompanySettings(tx, companyId);
      });
      this.logger.log(
        `[settings:uploadLogo] actor=${user.id} company=${companyId}`,
      );
      return saved;
    } catch (error) {
      if (reserved !== null) {
        const key = reserved;
        const survivor = await settleFailedUpload(
          this.cleanup,
          key,
          async () => {
            const branding = await this.branding(companyId);
            return branding.logo?.storageKey === key
              ? await this.readCompanySettings(this.prisma, companyId)
              : null;
          },
          (settleError) => {
            this.logger.error(
              `[settings:uploadLogo] could not settle the upload company=${companyId}: ${describeError(settleError)}`,
            );
          },
        );
        if (survivor !== null) return survivor;
      }
      throw this.fail('uploadLogo', error, MSG_LOGO_NOT_SAVED);
    }
  }

  /** Removes the logo; none stored is a 200 with nothing changed. */
  async removeLogo(user: AuthUser): Promise<CompanySettings> {
    const companyId = user.companyId;
    try {
      const result = await this.inTransaction(async (tx) => {
        await lockCompany(tx, `${companyId}:settings`);
        const row = await tx.setting.findUnique({
          where: { companyId_key: { companyId, key: BRANDING_KEY } },
          select: { id: true, value: true },
        });
        const previous =
          row === null ? null : (parseBrandingSetting(row.value)?.logo ?? null);
        if (row === null || previous === null) {
          return {
            settings: await this.readCompanySettings(tx, companyId),
            oldKey: null,
          };
        }
        await tx.setting.update({
          where: { id: row.id },
          data: { value: { logo: null } },
          select: { id: true },
        });
        await this.cleanup.dueNowWithin(tx, previous.storageKey);
        await this.audit.record(tx, user, [
          {
            action: 'setting.updated',
            entityId: row.id,
            before: { logo: auditLogo(previous) },
            after: { logo: null },
          },
        ]);
        return {
          settings: await this.readCompanySettings(tx, companyId),
          oldKey: previous.storageKey,
        };
      });
      if (result.oldKey !== null) {
        // After the commit. A failure leaves a file nobody can reach, for the job.
        try {
          await this.cleanup.remove(result.oldKey);
        } catch (error) {
          this.logger.error(
            `[settings:removeLogo] content not removed company=${companyId}: ${describeError(error)}`,
          );
        }
        this.logger.log(
          `[settings:removeLogo] actor=${user.id} company=${companyId}`,
        );
      }
      return result.settings;
    } catch (error) {
      throw this.fail('removeLogo', error, MSG_COMPANY_SAVE_FAILED);
    }
  }

  /** The stored image for the Company page preview; 404 "No logo" when none or missing. */
  async openLogo(user: AuthUser): Promise<LogoDownload> {
    try {
      const branding = await this.branding(user.companyId);
      if (branding.logo === null) throw new NotFoundException(MSG_NO_LOGO);
      try {
        const opened = await this.storage.open(branding.logo.storageKey);
        return {
          stream: opened.stream,
          contentType: branding.logo.contentType,
          size: opened.size,
        };
      } catch (error) {
        if (error instanceof StorageFileMissingError) {
          this.logger.error(
            `[settings:openLogo] logo content missing company=${user.companyId}`,
          );
          throw new NotFoundException(MSG_NO_LOGO);
        }
        throw error;
      }
    } catch (error) {
      throw this.fail('openLogo', error, MSG_COMPANY_LOAD_FAILED);
    }
  }

  /**
   * The logo's bytes for a document, or null. Never throws: a missing row, a
   * value that does not parse, missing content or any read error leaves the
   * logo out, and a send, a mark-as-sent or a download carries on without it.
   */
  async logoBytes(companyId: string): Promise<Buffer | null> {
    const skip = (reason: string): null => {
      this.logger.warn(
        `[settings:logoBytes] logo skipped company=${companyId} reason=${reason}`,
      );
      return null;
    };
    try {
      const row = await this.prisma.setting.findUnique({
        where: { companyId_key: { companyId, key: BRANDING_KEY } },
        select: { value: true },
      });
      if (row === null) return null;
      const parsed = parseBrandingSetting(row.value);
      if (parsed === null) return skip('invalid');
      if (parsed.logo === null) return null;
      let opened;
      try {
        opened = await this.storage.open(parsed.logo.storageKey);
      } catch (error) {
        return skip(
          error instanceof StorageFileMissingError ? 'missing' : 'unreadable',
        );
      }
      const chunks: Buffer[] = [];
      let total = 0;
      try {
        for await (const chunk of opened.stream as AsyncIterable<
          Buffer | string
        >) {
          const bytes = typeof chunk === 'string' ? Buffer.from(chunk) : chunk;
          total += bytes.length;
          if (total > COMPANY_LOGO_MAX_BYTES) {
            opened.stream.destroy();
            return skip('too_large');
          }
          chunks.push(bytes);
        }
      } catch {
        opened.stream.destroy();
        return skip('unreadable');
      }
      return Buffer.concat(chunks);
    } catch {
      return skip('error');
    }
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

  // --- helpers ---------------------------------------------------------------

  private parse(
    companyId: string,
    row: { value: Prisma.JsonValue } | null,
  ): CurrencyOptions {
    if (row === null) return copyOf(DEFAULT_CURRENCY_SETTING);
    const parsed = parseCurrencySetting(row.value);
    if (parsed === null) {
      this.logger.error(
        `[settings:currencies] invalid value key=${KEY} company=${companyId}`,
      );
      throw new InternalServerErrorException(MSG_LOAD_FAILED);
    }
    return parsed;
  }

  /**
   * One transaction under the company's settings lock: read, apply a pure
   * function, write, audit. Two admins saving together both keep their
   * change. No change means no write and no audit row.
   */
  private async change(
    user: AuthUser,
    method: string,
    apply: (setting: CurrencyOptions) => CurrencyChange,
  ): Promise<CurrencySettings> {
    const run = (tx: Prisma.TransactionClient): Promise<CurrencyOptions> =>
      this.changeWithin(tx, user, apply);
    try {
      let result: CurrencyOptions;
      try {
        result = await this.prisma.$transaction(run, DEFAULT_TX_OPTIONS);
      } catch (error) {
        if (!isDeadlock(error)) throw error;
        result = await this.prisma.$transaction(run, DEFAULT_TX_OPTIONS);
      }
      return toSettings(result);
    } catch (error) {
      throw this.fail(method, error, MSG_SAVE_FAILED);
    }
  }

  private async changeWithin(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    apply: (setting: CurrencyOptions) => CurrencyChange,
  ): Promise<CurrencyOptions> {
    await lockCompany(tx, `${user.companyId}:settings`);
    const row = await tx.setting.findUnique({
      where: { companyId_key: { companyId: user.companyId, key: KEY } },
      select: { value: true },
    });
    const current = this.parse(user.companyId, row);
    const change = apply(current);
    if (!change.ok) {
      throw new ConflictException(
        change.reason === 'ADD_FIRST' ? MSG_ADD_FIRST : MSG_IS_DEFAULT,
      );
    }
    if (!change.changed) return change.setting;

    const saved = await tx.setting.upsert({
      where: { companyId_key: { companyId: user.companyId, key: KEY } },
      create: {
        companyId: user.companyId,
        key: KEY,
        value: {
          default: change.setting.default,
          active: change.setting.active,
        },
      },
      update: {
        value: {
          default: change.setting.default,
          active: change.setting.active,
        },
      },
      select: { id: true },
    });
    const diff = diffFields(
      UPDATE_FIELDS,
      { defaultCurrency: current.default, activeCurrencies: current.active },
      {
        defaultCurrency: change.setting.default,
        activeCurrencies: change.setting.active,
      },
    );
    if (diff) {
      await this.audit.record(tx, user, [
        { action: 'setting.updated', entityId: saved.id, ...diff },
      ]);
    }
    this.logger.log(
      `[settings:currencies] actor=${user.id} setting=${saved.id} changes=${Object.keys(diff?.after ?? {}).join(',')}`,
    );
    return change.setting;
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
    this.logger.error(`[settings:${method}] ${describeError(error)}`);
    return new InternalServerErrorException(fallbackMessage);
  }
}
