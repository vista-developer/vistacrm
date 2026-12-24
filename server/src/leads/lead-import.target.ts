import { Injectable, type OnModuleInit } from '@nestjs/common';
import { fieldError } from '../common/errors/field-error';
import type { AuthUser } from '../common/types/auth-user';
import {
  ImportEntity,
  PermissionModule,
  type Prisma,
} from '../generated/prisma/client';
import { ImportRegistry } from '../imports/import-registry';
import type {
  ImportOptions,
  ImportTarget,
  ParsedRow,
  TargetContext,
} from '../imports/import-target';
import { LeadSourcesService } from '../lead-sources/lead-sources.service';
import { PrismaService } from '../prisma/prisma.service';
import { TagsService } from '../tags/tags.service';
import { UsersService } from '../users/users.service';
import {
  LEAD_IMPORT_COLUMNS,
  MSG_NO_SOURCE,
  isLeadPayload,
  parseLeadRow,
  type LeadContext,
} from './lead-import.parse';
import { LeadsService } from './leads.service';
import { hasPermission } from '../common/authorization/has-permission';
import { given, splitTags } from '../imports/import-parse';

const MODULE = PermissionModule.LEADS;

/**
 * Leads as an import target (plan 27, 5.6 to 5.8). Reads the file's headings,
 * checks each row with `CreateLeadDto`, finds matching stored leads, and adds
 * a row through `LeadsService.importWithin`. Always New.
 */
@Injectable()
export class LeadImportTarget implements ImportTarget, OnModuleInit {
  readonly entity = ImportEntity.LEADS;
  readonly module = MODULE;
  readonly title = 'Leads';
  readonly columns = LEAD_IMPORT_COLUMNS;

  constructor(
    private readonly registry: ImportRegistry,
    private readonly prisma: PrismaService,
    private readonly leads: LeadsService,
    private readonly sources: LeadSourcesService,
    private readonly users: UsersService,
    private readonly tags: TagsService,
  ) {}

  onModuleInit(): void {
    this.registry.register(this);
  }

  async checkOptions(user: AuthUser, options: ImportOptions): Promise<void> {
    if (options.defaultSourceId === undefined) {
      throw fieldError('defaultSourceId', MSG_NO_SOURCE);
    }
    const active = await this.sources.activeByName(user.companyId);
    if (!new Set(active.values()).has(options.defaultSourceId)) {
      throw fieldError('defaultSourceId', 'Choose an active lead source');
    }
  }

  async prepare(
    user: AuthUser,
    options: ImportOptions,
    raws: readonly Record<string, string>[],
  ): Promise<TargetContext> {
    const owners = raws.flatMap((raw) => given(raw.owner) ?? []);
    const tagNames = raws.flatMap((raw) => splitTags(raw.tags ?? '') ?? []);
    const [sources, people, unknownTags] = await Promise.all([
      this.sources.activeByName(user.companyId),
      this.users.importAssignees(user, MODULE, owners),
      hasPermission(user, MODULE, 'configure')
        ? Promise.resolve(new Set<string>())
        : this.tags.unknownNames(user.companyId, tagNames),
    ]);
    const ctx: LeadContext = { user, options, sources, people, unknownTags };
    return ctx;
  }

  parseRow(
    raw: Record<string, string>,
    row: number,
    ctx: TargetContext,
  ): ParsedRow {
    return parseLeadRow(raw, row, ctx);
  }

  async findDuplicates(
    user: AuthUser,
    rows: readonly ParsedRow[],
  ): Promise<Map<number, string>> {
    const emails = new Map<string, number[]>();
    const phones = new Map<string, number[]>();
    for (const row of rows) {
      for (const key of row.keys) {
        const book = key.label === 'email' ? emails : phones;
        const value = key.key.slice(key.key.indexOf(':') + 1);
        book.set(value, [...(book.get(value) ?? []), row.row]);
      }
    }
    const found = new Map<number, string>();
    const CHUNK = 500;
    const emailList = [...emails.keys()];
    const phoneList = [...phones.keys()];
    for (
      let i = 0;
      i < Math.max(emailList.length, phoneList.length);
      i += CHUNK
    ) {
      const where: Prisma.LeadWhereInput = {
        companyId: user.companyId,
        OR: [
          { normalizedEmail: { in: emailList.slice(i, i + CHUNK) } },
          { normalizedPhone: { in: phoneList.slice(i, i + CHUNK) } },
        ],
      };
      const stored = await this.prisma.lead.findMany({
        where,
        select: { normalizedEmail: true, normalizedPhone: true },
      });
      for (const lead of stored) {
        for (const n of emails.get(lead.normalizedEmail ?? '') ?? []) {
          found.set(n, 'A lead with this email already exists');
        }
        for (const n of phones.get(lead.normalizedPhone ?? '') ?? []) {
          if (!found.has(n))
            found.set(n, 'A lead with this phone already exists');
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
    if (!isLeadPayload(row.payload)) throw new Error('Wrong import row');
    await this.leads.importWithin(
      tx,
      user,
      row.payload.dto,
      row.payload.ownerId,
      importJobId,
    );
  }
}
