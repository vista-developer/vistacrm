import { Injectable, type OnModuleInit } from '@nestjs/common';
import { AccountsService } from '../accounts/accounts.service';
import { hasPermission } from '../common/authorization/has-permission';
import { normalizeDomain } from '../common/normalize';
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
import {
  CONTACT_IMPORT_COLUMNS,
  isContactPayload,
  parseContactRow,
  type ContactContext,
} from './contact-import.parse';
import { ContactsService } from './contacts.service';

const MODULE = PermissionModule.CONTACTS;

/**
 * Contacts as an import target (plan 27, 5.6 to 5.8). The Company column links
 * to a company the importer can see; the Primary, Billing and Documents flags
 * are not imported.
 */
@Injectable()
export class ContactImportTarget implements ImportTarget, OnModuleInit {
  readonly entity = ImportEntity.CONTACTS;
  readonly module = MODULE;
  readonly title = 'Contacts';
  readonly columns = CONTACT_IMPORT_COLUMNS;

  constructor(
    private readonly registry: ImportRegistry,
    private readonly prisma: PrismaService,
    private readonly contacts: ContactsService,
    private readonly accounts: AccountsService,
    private readonly users: UsersService,
    private readonly tags: TagsService,
  ) {}

  onModuleInit(): void {
    this.registry.register(this);
  }

  checkOptions(_user: AuthUser, options: ImportOptions): Promise<void> {
    assertKeyedOptions(options, 'Contacts with the same email');
    return Promise.resolve();
  }

  async prepare(
    user: AuthUser,
    options: ImportOptions,
    raws: readonly Record<string, string>[],
  ): Promise<TargetContext> {
    const owners = raws.flatMap((raw) => given(raw.owner) ?? []);
    const tagNames = raws.flatMap((raw) => splitTags(raw.tags ?? '') ?? []);
    const companies = raws.flatMap((raw) => given(raw.company) ?? []);
    const domains = companies.flatMap((text) => {
      const domain = normalizeDomain(text);
      return domain === null ? [] : [domain];
    });
    const [people, unknownTags, hits] = await Promise.all([
      this.users.importAssignees(user, MODULE, owners),
      hasPermission(user, PermissionModule.LEADS, 'configure')
        ? Promise.resolve(new Set<string>())
        : this.tags.unknownNames(user.companyId, tagNames),
      this.accounts.importLookup(user, companies, domains),
    ]);
    const byName = new Map<string, string[]>();
    const byDomain = new Map<string, string[]>();
    for (const hit of hits) {
      const name = hit.name.trim().toLowerCase();
      byName.set(name, [...(byName.get(name) ?? []), hit.id]);
      if (hit.domain !== null) {
        byDomain.set(hit.domain, [...(byDomain.get(hit.domain) ?? []), hit.id]);
      }
    }
    const ctx: ContactContext = {
      user,
      options,
      people,
      unknownTags,
      byName,
      byDomain,
    };
    return ctx;
  }

  parseRow(
    raw: Record<string, string>,
    row: number,
    ctx: TargetContext,
  ): ParsedRow {
    return parseContactRow(raw, row, ctx);
  }

  async findDuplicates(
    user: AuthUser,
    rows: readonly ParsedRow[],
  ): Promise<Map<number, string>> {
    const emails = new Map<string, number[]>();
    for (const row of rows) {
      for (const key of row.keys) {
        const value = key.key.slice(key.key.indexOf(':') + 1);
        emails.set(value, [...(emails.get(value) ?? []), row.row]);
      }
    }
    const list = [...emails.keys()];
    const found = new Map<number, string>();
    const CHUNK = 500;
    for (let i = 0; i < list.length; i += CHUNK) {
      const stored = await this.prisma.contact.findMany({
        where: {
          companyId: user.companyId,
          normalizedEmail: { in: list.slice(i, i + CHUNK) },
        },
        select: { normalizedEmail: true },
      });
      for (const contact of stored) {
        for (const n of emails.get(contact.normalizedEmail ?? '') ?? []) {
          found.set(n, 'A contact with this email already exists');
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
    if (!isContactPayload(row.payload)) throw new Error('Wrong import row');
    const { dto, assigneeId } = row.payload;
    if (assigneeId !== undefined && assigneeId !== user.id) {
      await this.users.lockAssignee(tx, user, assigneeId, [MODULE], 'ownerId');
    }
    await this.contacts.importWithin(tx, user, dto, assigneeId, importJobId);
  }
}
