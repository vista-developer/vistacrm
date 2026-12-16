import {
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
import type { CurrencySettings } from './settings.types';

const KEY = 'CURRENCY';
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
