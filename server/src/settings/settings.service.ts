import {
  BadRequestException,
  ConflictException,
  HttpException,
  Injectable,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';
import { diffFields } from '../audit/audit-diff';
import { AuditService } from '../audit/audit.service';
import { AUDIT_FIELD_ALLOW_LIST } from '../audit/audit.types';
import { DEFAULT_TX_OPTIONS } from '../common/constants';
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
import type { FollowUpPlanDto } from './dto/follow-up-plan.dto';
import type { CurrencySettings, FollowUpPlanSettings } from './settings.types';

const KEY = 'CURRENCY';
const PLAN_KEY = 'FOLLOW_UP_PLAN';
const VAT_KEY = 'VAT';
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

function toSettings(setting: CurrencyOptions): CurrencySettings {
  return { ...setting, available: availableCurrencies(setting.active) };
}

/** The only reader and writer of the company settings (plan 5.2a). */
@Injectable()
export class SettingsService {
  private readonly logger = new Logger(SettingsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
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
