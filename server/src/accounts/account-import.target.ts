import { Injectable, type OnModuleInit } from '@nestjs/common';
import { hasPermission } from '../common/authorization/has-permission';
import type { AuthUser } from '../common/types/auth-user';
import {
  ImportEntity,
  PermissionModule,
  type Prisma,
} from '../generated/prisma/client';
import { assertKeyedOptions, given, splitTags } from '../imports/import-parse';
import { ImportRegistry } from '../imports/import-registry';
import type {
  ImportOptions,
  ImportTarget,
  ParsedRow,
  TargetContext,
} from '../imports/import-target';
import { PrismaService } from '../prisma/prisma.service';
import { TagsService } from '../tags/tags.service';
import { UsersService } from '../users/users.service';
import { AccountsService } from './accounts.service';
import {
  ACCOUNT_IMPORT_COLUMNS,
  isAccountPayload,
  parseAccountRow,
  type AccountContext,
} from './account-import.parse';

const MODULE = PermissionModule.ACCOUNTS;

/**
 * Companies as an import target (plan 27, 5.6 to 5.8). Always added as
 * Prospects; a company becomes a client only through onboarding.
 */
@Injectable()
export class AccountImportTarget implements ImportTarget, OnModuleInit {
  readonly entity = ImportEntity.ACCOUNTS;
  readonly module = MODULE;
  readonly title = 'Companies';
  readonly columns = ACCOUNT_IMPORT_COLUMNS;

  constructor(
    private readonly registry: ImportRegistry,
    private readonly prisma: PrismaService,
    private readonly accounts: AccountsService,
    private readonly users: UsersService,
    private readonly tags: TagsService,
  ) {}

  onModuleInit(): void {
    this.registry.register(this);
  }

  checkOptions(_user: AuthUser, options: ImportOptions): Promise<void> {
    assertKeyedOptions(options, 'Companies with the same website');
    return Promise.resolve();
  }

  async prepare(
    user: AuthUser,
    options: ImportOptions,
    raws: readonly Record<string, string>[],
  ): Promise<TargetContext> {
    const owners = raws.flatMap((raw) => given(raw.owner) ?? []);
    const tagNames = raws.flatMap((raw) => splitTags(raw.tags ?? '') ?? []);
    const [people, unknownTags] = await Promise.all([
      this.users.importAssignees(user, MODULE, owners),
      hasPermission(user, PermissionModule.LEADS, 'configure')
        ? Promise.resolve(new Set<string>())
        : this.tags.unknownNames(user.companyId, tagNames),
    ]);
    const ctx: AccountContext = { user, options, people, unknownTags };
    return ctx;
  }

  parseRow(
    raw: Record<string, string>,
    row: number,
    ctx: TargetContext,
  ): ParsedRow {
    return parseAccountRow(raw, row, ctx);
  }

  async findDuplicates(
    user: AuthUser,
    rows: readonly ParsedRow[],
  ): Promise<Map<number, string>> {
    const byKey = new Map<string, number[]>();
    for (const row of rows) {
      for (const k of row.keys) {
        byKey.set(k.key, [...(byKey.get(k.key) ?? []), row.row]);
      }
    }
    const domains = [...byKey.keys()]
      .filter((k) => k.startsWith('domain:'))
      .map((k) => k.slice(7));
    const pairs = [...byKey.keys()]
      .filter((k) => k.startsWith('nametrn:'))
      .map((k) => {
        const [name = '', trn = ''] = k.slice(8).split('|');
        return { name, trn };
      });
    const found = new Map<number, string>();
    const CHUNK = 200;
    const longest = Math.max(domains.length, pairs.length);
    for (let i = 0; i < longest; i += CHUNK) {
      const stored = await this.prisma.account.findMany({
        where: {
          companyId: user.companyId,
          OR: [
            { normalizedDomain: { in: domains.slice(i, i + CHUNK) } },
            ...pairs
              .slice(i, i + CHUNK)
              .map((pair) => ({ normalizedName: pair.name, trn: pair.trn })),
          ],
        },
        select: { normalizedDomain: true, normalizedName: true, trn: true },
      });
      for (const account of stored) {
        for (const n of byKey.get(`domain:${account.normalizedDomain ?? ''}`) ??
          []) {
          found.set(n, 'A company with this website already exists');
        }
        for (const n of byKey.get(
          `nametrn:${account.normalizedName}|${account.trn ?? ''}`,
        ) ?? []) {
          if (!found.has(n)) {
            found.set(n, 'Same name and TRN as an existing company');
          }
        }
      }
    }
    return found;
  }

  async insert(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    row: ParsedRow,
    importJobId: string,
  ): Promise<void> {
    if (!isAccountPayload(row.payload)) throw new Error('Wrong import row');
    if (row.payload.ownerId !== user.id) {
      await this.users.lockAssignee(
        tx,
        user,
        row.payload.ownerId,
        [MODULE],
        'ownerId',
      );
    }
    await this.accounts.importWithin(
      tx,
      user,
      row.payload.dto,
      row.payload.ownerId,
      importJobId,
    );
  }
}
