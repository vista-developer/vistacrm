import {
  BadRequestException,
  ConflictException,
  HttpException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { diffFields } from '../audit/audit-diff';
import { AuditService } from '../audit/audit.service';
import {
  AUDIT_FIELD_ALLOW_LIST,
  type AuditLogoValue,
} from '../audit/audit.types';
import { BrandingService } from '../branding/branding.service';
import type { PreparedImage } from '../branding/branding.types';
import { DEFAULT_TX_OPTIONS, QUOTATION_NUMBER_MAX } from '../common/constants';
import { fieldError } from '../common/errors/field-error';
import { normalizePhone } from '../common/normalize/phone';
import {
  formatNumber,
  peekNumberValue,
  periodOf,
  raiseNextValue,
} from '../common/numbering';
import { hasCode, isDeadlock, lockCompany } from '../common/db-helpers';
import { describeError } from '../common/errors/describe-error';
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
} from './branding';
import {
  defaultCompanyProfile,
  parseCompanyProfile,
  type CompanyProfile,
} from './company-profile';
import {
  DEFAULT_QUOTATION_SETTINGS,
  copyOfQuotationSettings,
  numberPatternProblem,
  parseQuotationSettings,
  type QuotationSetting,
} from './quotation-settings';
import {
  ibanEnd,
  parseCompanyBank,
  type CompanyBankDetails,
} from './company-bank';
import {
  DEFAULT_PROFORMA_SETTINGS,
  copyOfProformaSettings,
  parseProformaSettings,
  type ProformaSetting,
} from './proforma-settings';
import type { SaveCompanyBankDto } from './dto/company-bank.dto';
import type { SaveProformaSettingsDto } from './dto/proforma-settings.dto';
import type { SavePeriodProformaSettingsDto } from './dto/period-proforma-settings.dto';
import {
  DEFAULT_PERIOD_PROFORMA_SETTINGS,
  copyOfPeriodProformaSettings,
  parsePeriodProformaSettings,
  type PeriodProformaSetting,
} from './period-proforma-settings';
import type { CompanySettingsDto } from './dto/company-settings.dto';
import type { QuotationSettingsDto } from './dto/quotation-settings.dto';
import type { FollowUpPlanDto } from './dto/follow-up-plan.dto';
import type {
  CompanyBank,
  CompanySettings,
  CurrencySettings,
  FollowUpPlanSettings,
  LogoDownload,
  PeriodProformaSettingsRead,
  ProformaSettingsRead,
  PublicLegalEntity,
  QuotationSettingsRead,
  UploadedLogoFile,
} from './settings.types';

const KEY = 'CURRENCY';
const PLAN_KEY = 'FOLLOW_UP_PLAN';
const VAT_KEY = 'VAT';
const QUOTATIONS_KEY = 'QUOTATIONS';
const PROFORMAS_KEY = 'PROFORMAS';
const PERIOD_PROFORMAS_KEY = 'PERIOD_PROFORMAS';
const BANK_KEY = 'COMPANY_BANK';
const PROFILE_KEY = 'COMPANY_PROFILE';
const BRANDING_KEY = 'COMPANY_BRANDING';
const MSG_QUOTATIONS_LOAD_FAILED = 'Failed to load the quotation settings';
const MSG_QUOTATIONS_SAVE_FAILED = 'Failed to save the quotation settings';
const MSG_PROFORMAS_LOAD_FAILED = 'Failed to load the proforma settings';
const MSG_PROFORMAS_SAVE_FAILED = 'Failed to save the proforma settings';
const MSG_PERIOD_PROFORMAS_LOAD_FAILED =
  'Failed to load the later-period proforma settings';
const MSG_PERIOD_PROFORMAS_SAVE_FAILED =
  'Failed to save the later-period proforma settings';
const MSG_BANK_LOAD_FAILED = 'Failed to load the bank details';
const MSG_BANK_SAVE_FAILED = 'Failed to save the bank details';
const MSG_COMPANY_LOAD_FAILED = 'Failed to load the company settings';
const MSG_COMPANY_SAVE_FAILED = 'Failed to save the company settings';
const MSG_SETTINGS_CHANGED =
  'These settings were just changed. Reload and try again';
const MSG_BAD_PHONE = 'Enter a valid phone number';
const MSG_BAD_RATE = 'Enter a rate from 0 to 100';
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

/** The logo as an audit row shows it: never the storage key or the file name. */
function auditLogo(
  imageId: string,
  info: {
    contentType: string;
    byteSize: number;
    width: number;
    height: number;
  },
): AuditLogoValue {
  return {
    imageId,
    contentType: info.contentType,
    byteSize: info.byteSize,
    width: info.width,
    height: info.height,
  };
}

function toSettings(setting: CurrencyOptions): CurrencySettings {
  return { ...setting, available: availableCurrencies(setting.active) };
}

/** The only reader and writer of the company settings (plan 5.2a). */
@Injectable()
export class SettingsService {
  private readonly logger = new Logger(SettingsService.name);
  /** Companies whose invalid PERIOD_PROFORMAS value was already logged. */
  private readonly badPeriodSettings = new Set<string>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly images: BrandingService,
  ) {}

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

  // --- quotation settings (plan 19 section 3, plan 19a 5.9) ---------------------------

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
      numberPattern: dto.numberPattern,
      sequenceDigits: dto.sequenceDigits,
      resetEvery: dto.resetEvery,
      validityDays: dto.validityDays,
      emailSubject: dto.emailSubject,
      emailMessage: dto.emailMessage,
    });
    if (next === null) {
      // The pattern is the likeliest cause: report it on its own field.
      const problem = numberPatternProblem(dto.numberPattern, dto.resetEvery);
      if (problem !== null) throw fieldError('numberPattern', problem);
      throw new BadRequestException('Check the quotation settings');
    }
    // The longest number this format can make must still fit the 40 character limit.
    const longest = formatNumber(
      {
        pattern: next.numberPattern,
        prefix: 'XXXXXXXXXX',
        digits: next.sequenceDigits,
      },
      '2026-12-31',
      999_999,
    );
    if (longest.length > QUOTATION_NUMBER_MAX) {
      throw fieldError(
        'numberPattern',
        'This format makes numbers longer than 40 characters',
      );
    }
    try {
      return await this.inTransaction((tx) =>
        this.saveQuotationSettingsWithin(
          tx,
          user,
          dto.updatedAt ?? null,
          next,
          dto.nextSequence,
        ),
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
    nextSequence: number | undefined,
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

    // The counter of the current period goes first, so a refusal changes nothing.
    let raised: number | null = null;
    if (nextSequence !== undefined) {
      const period = periodOf(
        new Date(),
        user.company.timezone,
        next.resetEvery,
      );
      const before = await peekNumberValue(tx, user.companyId, period);
      if (nextSequence !== before) {
        if (!(await raiseNextValue(tx, user.companyId, period, nextSequence))) {
          throw fieldError(
            'nextSequence',
            `Numbers up to ${before - 1} are already used. Choose ${before} or more`,
          );
        }
        raised = nextSequence;
      }
    }

    const unchanged =
      row !== null && JSON.stringify(current) === JSON.stringify(next);
    let settingId = row?.id ?? null;
    let updatedAt = stamp;
    if (!unchanged) {
      const saved = await tx.setting.upsert({
        where: {
          companyId_key: { companyId: user.companyId, key: QUOTATIONS_KEY },
        },
        create: { companyId: user.companyId, key: QUOTATIONS_KEY, value: next },
        update: { value: next },
        select: { id: true, updatedAt: true },
      });
      settingId = saved.id;
      updatedAt = saved.updatedAt.toISOString();
    }
    const summary = (setting: QuotationSetting): Record<string, unknown> => ({
      prefix: setting.prefix,
      numberPattern: setting.numberPattern,
      sequenceDigits: String(setting.sequenceDigits),
      resetEvery: setting.resetEvery,
      validityDays: String(setting.validityDays),
      emailSubject: setting.emailSubject,
      emailMessage: setting.emailMessage,
    });
    const diff = diffFields(UPDATE_FIELDS, summary(current), summary(next));
    const after = {
      ...(diff?.after ?? {}),
      ...(raised === null ? {} : { nextSequence: String(raised) }),
    };
    if (settingId !== null && Object.keys(after).length > 0) {
      await this.audit.record(tx, user, [
        {
          action: 'setting.updated',
          entityId: settingId,
          before: diff?.before ?? {},
          after,
        },
      ]);
    }
    this.logger.log(
      `[settings:quotationSettings] actor=${user.id} changes=${Object.keys(after).join(',')}`,
    );
    return { ...next, updatedAt };
  }

  // --- proforma settings and bank details (plan 20, 3.4) -------------------------------

  /** The PROFORMAS setting. Missing row: the defaults. Invalid value: 500, logged. */
  async proformaSettings(
    companyId: string,
    db: SettingsDb = this.prisma,
  ): Promise<ProformaSetting> {
    const row = await db.setting.findUnique({
      where: { companyId_key: { companyId, key: PROFORMAS_KEY } },
      select: { value: true },
    });
    if (row === null) return copyOfProformaSettings(DEFAULT_PROFORMA_SETTINGS);
    const parsed = parseProformaSettings(row.value);
    if (parsed === null) {
      this.logger.error(
        `[settings:proformaSettings] invalid value key=${PROFORMAS_KEY} company=${companyId}`,
      );
      throw new InternalServerErrorException(MSG_PROFORMAS_LOAD_FAILED);
    }
    return parsed;
  }

  async getProformaSettings(user: AuthUser): Promise<ProformaSettingsRead> {
    try {
      const row = await this.prisma.setting.findUnique({
        where: {
          companyId_key: { companyId: user.companyId, key: PROFORMAS_KEY },
        },
        select: { updatedAt: true },
      });
      const setting = await this.proformaSettings(user.companyId);
      return { ...setting, updatedAt: row?.updatedAt.toISOString() ?? null };
    } catch (error) {
      throw this.fail('getProformaSettings', error, MSG_PROFORMAS_LOAD_FAILED);
    }
  }

  async saveProformaSettings(
    user: AuthUser,
    dto: SaveProformaSettingsDto,
  ): Promise<ProformaSettingsRead> {
    const next = parseProformaSettings({
      prefix: dto.prefix,
      numberPattern: dto.numberPattern,
      sequenceDigits: dto.sequenceDigits,
      resetEvery: dto.resetEvery,
      dueDays: dto.dueDays,
      emailSubject: dto.emailSubject,
      emailMessage: dto.emailMessage,
    });
    if (next === null) {
      const problem = numberPatternProblem(dto.numberPattern, dto.resetEvery);
      if (problem !== null) throw fieldError('numberPattern', problem);
      throw new BadRequestException('Check the proforma settings');
    }
    // The longest number this format can make must still fit the 40 character limit.
    const longest = formatNumber(
      {
        pattern: next.numberPattern,
        prefix: 'XXXXXXXXXX',
        digits: next.sequenceDigits,
      },
      '2026-12-31',
      999_999,
    );
    if (longest.length > QUOTATION_NUMBER_MAX) {
      throw fieldError(
        'numberPattern',
        'This format makes numbers longer than 40 characters',
      );
    }
    try {
      return await this.inTransaction((tx) =>
        this.saveProformaSettingsWithin(
          tx,
          user,
          dto.updatedAt ?? null,
          next,
          dto.nextSequence,
        ),
      );
    } catch (error) {
      throw this.fail('saveProformaSettings', error, MSG_PROFORMAS_SAVE_FAILED);
    }
  }

  private async saveProformaSettingsWithin(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    expected: string | null,
    next: ProformaSetting,
    nextSequence: number | undefined,
  ): Promise<ProformaSettingsRead> {
    await lockCompany(tx, `${user.companyId}:settings`);
    const row = await tx.setting.findUnique({
      where: {
        companyId_key: { companyId: user.companyId, key: PROFORMAS_KEY },
      },
      select: { id: true, value: true, updatedAt: true },
    });
    const stamp = row?.updatedAt.toISOString() ?? null;
    if (expected !== stamp) throw new ConflictException(MSG_SETTINGS_CHANGED);
    const current =
      row === null
        ? copyOfProformaSettings(DEFAULT_PROFORMA_SETTINGS)
        : (parseProformaSettings(row.value) ??
          copyOfProformaSettings(DEFAULT_PROFORMA_SETTINGS));

    // The counter of the current period goes first, so a refusal changes nothing.
    let raised: number | null = null;
    if (nextSequence !== undefined) {
      const period = periodOf(
        new Date(),
        user.company.timezone,
        next.resetEvery,
      );
      const before = await peekNumberValue(
        tx,
        user.companyId,
        period,
        'PROFORMA',
      );
      if (nextSequence !== before) {
        if (
          !(await raiseNextValue(
            tx,
            user.companyId,
            period,
            nextSequence,
            'PROFORMA',
          ))
        ) {
          throw fieldError(
            'nextSequence',
            `Numbers up to ${before - 1} are already used. Choose ${before} or more`,
          );
        }
        raised = nextSequence;
      }
    }

    const unchanged =
      row !== null && JSON.stringify(current) === JSON.stringify(next);
    let settingId = row?.id ?? null;
    let updatedAt = stamp;
    if (!unchanged) {
      const saved = await tx.setting.upsert({
        where: {
          companyId_key: { companyId: user.companyId, key: PROFORMAS_KEY },
        },
        create: { companyId: user.companyId, key: PROFORMAS_KEY, value: next },
        update: { value: next },
        select: { id: true, updatedAt: true },
      });
      settingId = saved.id;
      updatedAt = saved.updatedAt.toISOString();
    }
    const summary = (setting: ProformaSetting): Record<string, unknown> => ({
      prefix: setting.prefix,
      numberPattern: setting.numberPattern,
      sequenceDigits: String(setting.sequenceDigits),
      resetEvery: setting.resetEvery,
      dueDays: String(setting.dueDays),
      emailSubject: setting.emailSubject,
      emailMessage: setting.emailMessage,
    });
    const diff = diffFields(UPDATE_FIELDS, summary(current), summary(next));
    const after = {
      ...(diff?.after ?? {}),
      ...(raised === null ? {} : { nextSequence: String(raised) }),
    };
    if (settingId !== null && Object.keys(after).length > 0) {
      await this.audit.record(tx, user, [
        {
          action: 'setting.updated',
          entityId: settingId,
          before: diff?.before ?? {},
          after,
        },
      ]);
    }
    this.logger.log(
      `[settings:proformaSettings] actor=${user.id} changes=${Object.keys(after).join(',')}`,
    );
    return { ...next, updatedAt };
  }

  // --- later-period proformas (plan 23, 3) -------------------------------------------

  /**
   * The PERIOD_PROFORMAS setting. Missing row, or a value that does not
   * parse: the defaults (the invalid value is logged once per company).
   */
  async periodProformaSettings(
    companyId: string,
    db: SettingsDb = this.prisma,
  ): Promise<PeriodProformaSetting> {
    const row = await db.setting.findUnique({
      where: { companyId_key: { companyId, key: PERIOD_PROFORMAS_KEY } },
      select: { value: true },
    });
    if (row === null) {
      return copyOfPeriodProformaSettings(DEFAULT_PERIOD_PROFORMA_SETTINGS);
    }
    const parsed = parsePeriodProformaSettings(row.value);
    if (parsed === null) {
      if (!this.badPeriodSettings.has(companyId)) {
        this.badPeriodSettings.add(companyId);
        this.logger.error(
          `[settings:periodProformaSettings] invalid value key=${PERIOD_PROFORMAS_KEY} company=${companyId}`,
        );
      }
      return copyOfPeriodProformaSettings(DEFAULT_PERIOD_PROFORMA_SETTINGS);
    }
    return parsed;
  }

  async getPeriodProformaSettings(
    user: AuthUser,
  ): Promise<PeriodProformaSettingsRead> {
    try {
      const row = await this.prisma.setting.findUnique({
        where: {
          companyId_key: {
            companyId: user.companyId,
            key: PERIOD_PROFORMAS_KEY,
          },
        },
        select: { updatedAt: true },
      });
      return {
        ...(await this.periodProformaSettings(user.companyId)),
        updatedAt: row?.updatedAt.toISOString() ?? null,
      };
    } catch (error) {
      throw this.fail(
        'getPeriodProformaSettings',
        error,
        MSG_PERIOD_PROFORMAS_LOAD_FAILED,
      );
    }
  }

  async savePeriodProformaSettings(
    user: AuthUser,
    dto: SavePeriodProformaSettingsDto,
  ): Promise<PeriodProformaSettingsRead> {
    const next = parsePeriodProformaSettings({
      auto: dto.auto,
      daysBefore: dto.daysBefore,
      sendTime: dto.sendTime,
    });
    if (next === null) {
      throw new BadRequestException('Check the later-period settings');
    }
    try {
      return await this.inTransaction((tx) =>
        this.savePeriodProformaSettingsWithin(
          tx,
          user,
          dto.updatedAt ?? null,
          next,
        ),
      );
    } catch (error) {
      throw this.fail(
        'savePeriodProformaSettings',
        error,
        MSG_PERIOD_PROFORMAS_SAVE_FAILED,
      );
    }
  }

  private async savePeriodProformaSettingsWithin(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    expected: string | null,
    next: PeriodProformaSetting,
  ): Promise<PeriodProformaSettingsRead> {
    await lockCompany(tx, `${user.companyId}:settings`);
    const row = await tx.setting.findUnique({
      where: {
        companyId_key: {
          companyId: user.companyId,
          key: PERIOD_PROFORMAS_KEY,
        },
      },
      select: { id: true, value: true, updatedAt: true },
    });
    const stamp = row?.updatedAt.toISOString() ?? null;
    if (expected !== stamp) throw new ConflictException(MSG_SETTINGS_CHANGED);
    const current =
      row === null
        ? copyOfPeriodProformaSettings(DEFAULT_PERIOD_PROFORMA_SETTINGS)
        : (parsePeriodProformaSettings(row.value) ??
          copyOfPeriodProformaSettings(DEFAULT_PERIOD_PROFORMA_SETTINGS));
    const unchanged =
      row !== null && JSON.stringify(current) === JSON.stringify(next);
    let settingId = row?.id ?? null;
    let updatedAt = stamp;
    if (!unchanged) {
      const saved = await tx.setting.upsert({
        where: {
          companyId_key: {
            companyId: user.companyId,
            key: PERIOD_PROFORMAS_KEY,
          },
        },
        create: {
          companyId: user.companyId,
          key: PERIOD_PROFORMAS_KEY,
          value: next,
        },
        update: { value: next },
        select: { id: true, updatedAt: true },
      });
      settingId = saved.id;
      updatedAt = saved.updatedAt.toISOString();
    }
    const summary = (
      setting: PeriodProformaSetting,
    ): Record<string, unknown> => ({
      periodProformaAuto: String(setting.auto),
      periodProformaDaysBefore: String(setting.daysBefore),
      periodProformaSendTime: setting.sendTime,
    });
    const diff = diffFields(UPDATE_FIELDS, summary(current), summary(next));
    if (settingId !== null && diff !== null) {
      await this.audit.record(tx, user, [
        {
          action: 'setting.updated',
          entityId: settingId,
          before: diff.before,
          after: diff.after,
        },
      ]);
    }
    this.logger.log(
      `[settings:periodProformaSettings] actor=${user.id} changes=${Object.keys(diff?.after ?? {}).join(',')}`,
    );
    return { ...next, updatedAt };
  }

  /**
   * The bank details a proforma prints, or null when none were saved. Never
   * throws for a value that does not parse: the document is then made without
   * a bank block, and the error is logged (the staff see "no bank details").
   */
  async companyBank(
    companyId: string,
    db: SettingsDb = this.prisma,
  ): Promise<CompanyBankDetails | null> {
    const row = await db.setting.findUnique({
      where: { companyId_key: { companyId, key: BANK_KEY } },
      select: { value: true },
    });
    if (row === null) return null;
    const parsed = parseCompanyBank(row.value);
    if (parsed === null) {
      this.logger.error(
        `[settings:companyBank] invalid value key=${BANK_KEY} company=${companyId}`,
      );
    }
    return parsed;
  }

  async getCompanyBank(user: AuthUser): Promise<CompanyBank> {
    try {
      const row = await this.prisma.setting.findUnique({
        where: { companyId_key: { companyId: user.companyId, key: BANK_KEY } },
        select: { updatedAt: true },
      });
      return {
        bank: await this.companyBank(user.companyId),
        updatedAt: row?.updatedAt.toISOString() ?? null,
      };
    } catch (error) {
      throw this.fail('getCompanyBank', error, MSG_BANK_LOAD_FAILED);
    }
  }

  async saveCompanyBank(
    user: AuthUser,
    dto: SaveCompanyBankDto,
  ): Promise<CompanyBank> {
    const next: CompanyBankDetails | null =
      dto.bank === null
        ? null
        : {
            accountName: dto.bank.accountName,
            bankName: dto.bank.bankName,
            iban: dto.bank.iban,
            accountNumber: dto.bank.accountNumber ?? null,
            branch: dto.bank.branch ?? null,
            swift: dto.bank.swift ?? null,
          };
    if (next !== null && parseCompanyBank(next) === null) {
      throw new BadRequestException('Check the bank details');
    }
    try {
      return await this.inTransaction(async (tx) => {
        await lockCompany(tx, `${user.companyId}:settings`);
        const row = await tx.setting.findUnique({
          where: {
            companyId_key: { companyId: user.companyId, key: BANK_KEY },
          },
          select: { id: true, value: true, updatedAt: true },
        });
        const stamp = row?.updatedAt.toISOString() ?? null;
        if ((dto.updatedAt ?? null) !== stamp) {
          throw new ConflictException(MSG_SETTINGS_CHANGED);
        }
        const current = row === null ? null : parseCompanyBank(row.value);
        if (JSON.stringify(current) === JSON.stringify(next) && row !== null) {
          return { bank: current, updatedAt: stamp };
        }
        if (next === null && row === null) {
          return { bank: null, updatedAt: null };
        }
        const saved =
          next === null
            ? null
            : await tx.setting.upsert({
                where: {
                  companyId_key: { companyId: user.companyId, key: BANK_KEY },
                },
                create: {
                  companyId: user.companyId,
                  key: BANK_KEY,
                  value: next,
                },
                update: { value: next },
                select: { id: true, updatedAt: true },
              });
        if (next === null && row !== null) {
          await tx.setting.delete({ where: { id: row.id } });
        }
        // Only that it changed and the last four characters; never the number.
        await this.audit.record(tx, user, [
          {
            action: 'setting.updated',
            entityId: saved?.id ?? row?.id ?? user.companyId,
            before: {
              bank: current === null ? 'none' : 'saved',
              ibanEnd: current === null ? null : ibanEnd(current.iban),
            },
            after: {
              bank: next === null ? 'none' : 'saved',
              ibanEnd: next === null ? null : ibanEnd(next.iban),
            },
          },
        ]);
        this.logger.log(`[settings:companyBank] actor=${user.id} changed`);
        return {
          bank: next,
          updatedAt: saved?.updatedAt.toISOString() ?? null,
        };
      });
    } catch (error) {
      throw this.fail('saveCompanyBank', error, MSG_BANK_SAVE_FAILED);
    }
  }

  // --- company profile, VAT rate and logo (plan 19 4.1, plan 19a 5.8) -------------------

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

  /**
   * Plan 28, 4.4a: for the public legal pages, with no signed-in person. One
   * company per deployment in v1: the oldest. Reads only six fields of the
   * profile; never the TRN, the bank or anything else.
   */
  async publicLegalEntity(): Promise<PublicLegalEntity> {
    try {
      const company = await this.prisma.company.findFirst({
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        select: { id: true },
      });
      if (company === null) {
        return {
          legalName: '',
          addressLines: [],
          email: null,
          privacyEmail: null,
          phone: null,
          website: null,
        };
      }
      const profile = await this.companyProfile(company.id);
      return {
        legalName: profile.legalName,
        addressLines: profile.addressLines,
        email: profile.email,
        privacyEmail: profile.privacyEmail ?? profile.email,
        phone: profile.phone,
        website: profile.website,
      };
    } catch (error) {
      throw this.fail('publicLegalEntity', error, MSG_COMPANY_LOAD_FAILED);
    }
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

  /**
   * The id of the company logo image, or null. Never throws: a value that does
   * not parse leaves the logo out, and a send or a download carries on without it.
   */
  async currentLogoImageId(
    companyId: string,
    db: SettingsDb = this.prisma,
  ): Promise<string | null> {
    try {
      return (await this.branding(companyId, db)).logo?.imageId ?? null;
    } catch {
      return null;
    }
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
    const logo =
      branding.logo === null
        ? null
        : await this.images.logoInfo(db, companyId, branding.logo.imageId);
    return {
      ...profile,
      vatRate,
      logo,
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
    const additionalPhones: string[] = [];
    for (const [index, entry] of (dto.additionalPhones ?? []).entries()) {
      if (entry.trim() === '') continue;
      const result = normalizePhone(entry);
      if (!result.valid) {
        throw fieldError(`additionalPhones.${index}`, MSG_BAD_PHONE);
      }
      if (!additionalPhones.includes(result.e164)) {
        additionalPhones.push(result.e164);
      }
    }
    const vat = parseVatSetting({ rate: dto.vatRate });
    if (vat === null) throw fieldError('vatRate', MSG_BAD_RATE);
    const profile = parseCompanyProfile({
      legalName: dto.legalName,
      addressLines: dto.addressLines,
      trn: dto.trn ?? null,
      phone,
      additionalPhones,
      email: dto.email ?? null,
      privacyEmail: dto.privacyEmail ?? null,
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
      additionalPhones: value.additionalPhones,
      email: value.email,
      privacyEmail: value.privacyEmail,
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

  // --- the logo (plan 19a, 5.8) -----------------------------------------------------

  /**
   * Upload and replace: every refusal happens before anything is stored (in
   * `BrandingService.prepare`), the content is saved with no transaction open,
   * and a failure afterwards settles the clean-up row.
   */
  async uploadLogo(
    user: AuthUser,
    file: UploadedLogoFile | undefined,
  ): Promise<CompanySettings> {
    const companyId = user.companyId;
    let prepared: PreparedImage | null = null;
    try {
      prepared = await this.images.prepare(user, 'LOGO', file);
      const image = prepared;
      const result = await this.inTransaction(async (tx) => {
        await lockCompany(tx, `${companyId}:settings`);
        const row = await tx.setting.findUnique({
          where: { companyId_key: { companyId, key: BRANDING_KEY } },
          select: { value: true },
        });
        const previousId =
          row === null
            ? null
            : (parseBrandingSetting(row.value)?.logo?.imageId ?? null);
        const previousInfo =
          previousId === null
            ? null
            : await this.images.logoInfo(tx, companyId, previousId);
        const created = await this.images.createWithin(tx, user, image, false);
        const written = await tx.setting.upsert({
          where: { companyId_key: { companyId, key: BRANDING_KEY } },
          create: {
            companyId,
            key: BRANDING_KEY,
            value: { logo: { imageId: created.id } },
          },
          update: { value: { logo: { imageId: created.id } } },
          select: { id: true },
        });
        // The old logo stays when a sent quotation still shows it.
        const oldKey =
          previousId === null
            ? null
            : await this.images.deleteIfUnusedWithin(tx, companyId, previousId);
        await this.audit.record(tx, user, [
          {
            action: 'setting.updated',
            entityId: written.id,
            before: {
              logo:
                previousInfo === null || previousId === null
                  ? null
                  : auditLogo(previousId, previousInfo),
            },
            after: {
              logo: auditLogo(created.id, {
                contentType: image.contentType,
                byteSize: image.byteSize,
                width: image.width,
                height: image.height,
              }),
            },
          },
        ]);
        return {
          settings: await this.readCompanySettings(tx, companyId),
          oldKey,
        };
      });
      await this.images.removeContent(result.oldKey);
      this.logger.log(
        `[settings:uploadLogo] actor=${user.id} company=${companyId}`,
      );
      return result.settings;
    } catch (error) {
      if (prepared !== null) {
        const survivor = await this.images.abandon(companyId, prepared);
        if (survivor !== null) {
          try {
            const current = await this.branding(companyId);
            if (current.logo?.imageId === survivor) {
              return await this.readCompanySettings(this.prisma, companyId);
            }
          } catch {
            // Fall through to the original error.
          }
        }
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
        const previousId =
          row === null
            ? null
            : (parseBrandingSetting(row.value)?.logo?.imageId ?? null);
        if (row === null || previousId === null) {
          return {
            settings: await this.readCompanySettings(tx, companyId),
            oldKey: null,
          };
        }
        const info = await this.images.logoInfo(tx, companyId, previousId);
        await tx.setting.update({
          where: { id: row.id },
          data: { value: { logo: null } },
          select: { id: true },
        });
        const oldKey = await this.images.deleteIfUnusedWithin(
          tx,
          companyId,
          previousId,
        );
        await this.audit.record(tx, user, [
          {
            action: 'setting.updated',
            entityId: row.id,
            before: {
              logo: info === null ? null : auditLogo(previousId, info),
            },
            after: { logo: null },
          },
        ]);
        return {
          settings: await this.readCompanySettings(tx, companyId),
          oldKey,
        };
      });
      await this.images.removeContent(result.oldKey);
      this.logger.log(
        `[settings:removeLogo] actor=${user.id} company=${companyId}`,
      );
      return result.settings;
    } catch (error) {
      throw this.fail('removeLogo', error, MSG_COMPANY_SAVE_FAILED);
    }
  }

  /** The stored image for the Company page preview; 404 "No logo" when none or missing. */
  async openLogo(user: AuthUser): Promise<LogoDownload> {
    try {
      const imageId = await this.currentLogoImageId(user.companyId);
      if (imageId === null) throw new NotFoundException(MSG_NO_LOGO);
      const logo = await this.images.openLogo(user.companyId, imageId);
      if (logo === null) throw new NotFoundException(MSG_NO_LOGO);
      return logo;
    } catch (error) {
      throw this.fail('openLogo', error, MSG_COMPANY_LOAD_FAILED);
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
