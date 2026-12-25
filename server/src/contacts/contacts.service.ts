import { PERSON_REF_SELECT } from '../common/person-ref';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { isEmail } from 'class-validator';
import { AccountsService } from '../accounts/accounts.service';
import { AuditService } from '../audit/audit.service';
import { diffFields, diffTagsById } from '../audit/audit-diff';
import { AUDIT_FIELD_ALLOW_LIST, type Via } from '../audit/audit.types';
import {
  classifySkipped,
  type MovedRecord,
  type OwnedRecords,
  type RecordMove,
  type RecordOwner,
} from '../ownership/ownership.types';
import { hasPermission } from '../common/authorization/has-permission';
import { mergeById, type SearchCandidate } from '../common/types/search';
import {
  isInScope,
  ownerScope,
  scopeUserIds,
} from '../common/authorization/owner-scope';
import {
  CONTACT_DUPLICATES_MAX,
  CONTACT_SEARCH_MAX_WORDS,
  SEARCH_CANDIDATES,
  DEFAULT_TX_OPTIONS,
} from '../common/constants';
import { hasCode, isDeadlock, p2002Targets } from '../common/db-helpers';
import { toTagRef } from '../tags/tag-color';
import {
  MSG_UNDO_GONE,
  notFromLead,
  type ContactUndoFacts,
  type UndoContext,
} from '../common/undo';
import { describeError } from '../common/errors/describe-error';
import { FORBIDDEN_MESSAGE } from '../common/guards/permission.guard';
import { fieldError } from '../common/errors/field-error';
import { normalizePhone, phoneSearchDigits } from '../common/normalize';
import type { AuthUser } from '../common/types/auth-user';
import type { RecordAccess } from '../common/types/record-access';
import type { Paginated } from '../common/types/paginated';
import type { ConversionRef } from '../leads/leads.types';
import { PermissionModule, Prisma } from '../generated/prisma/client';
import { sortInWords } from '../common/export/export-about';
import type { ExportCount, ExportFile } from '../common/export/export-columns';
import {
  assertCanExport,
  countExport,
  runExport,
} from '../common/export/export-runner';
import { UsersService } from '../users/users.service';
import {
  CONTACT_EXPORT_SPEC,
  describeContactFilters,
} from './contact-export.columns';
import type { ExportContactsDto } from './dto/export-contacts.dto';
import { PrismaService } from '../prisma/prisma.service';
import { TagsService } from '../tags/tags.service';
import type {
  AccountRef,
  BillingContactChange,
  BillingContactsView,
  ContactDetail,
  ContactEmailOption,
  ContactDuplicateMatch,
  ContactDuplicateReason,
  ContactDuplicates,
  ContactSummary,
} from './contacts.types';
import type { CheckContactDuplicatesDto } from './dto/check-contact-duplicates.dto';
import type {
  CreateContactDto,
  UpdateContactDto,
} from './dto/contact-fields.dto';
import type { ContactSort, ListContactsDto } from './dto/list-contacts.dto';

const MODULE = PermissionModule.CONTACTS;
const ACCOUNTS_MODULE = PermissionModule.ACCOUNTS;

const MSG_NOT_FOUND = 'Contact not found';
const MSG_ARCHIVED_READONLY = 'Unarchive this contact before editing it';
const MSG_ALREADY_ARCHIVED = 'This contact is already archived';
const MSG_NOT_ARCHIVED = 'This contact is not archived';
const MSG_EMAIL_TAKEN = 'Another contact already uses this email';
const MSG_BAD_PHONE = 'Enter a valid phone number';
const MSG_NEEDS_ACCOUNT = 'Choose a company first';
const MSG_LINK_INVALID = 'Choose an active contact of this company';
const MSG_CHOOSE_CONTACTS = 'Choose contacts of this company';
const MSG_NEEDS_EMAIL = 'Choose at least one contact with an email address';
const BILLING_CONTACTS_MAX = 100;
const MSG_PRIMARY_LOCKED =
  "This company already has a primary contact you can't change";
const MSG_PRIMARY_RACE = 'The primary contact was just changed. Try again';
const MSG_CHANGED =
  'This contact was just changed by someone else. Reload and try again';
const MSG_DUP_EMPTY = 'Provide an email, a phone number, or a name and company';
const MSG_SAVE_FAILED = 'Failed to save contact';
const UPDATE_FIELDS = AUDIT_FIELD_ALLOW_LIST['contact.updated'] ?? [];
const ROLE_FIELDS = AUDIT_FIELD_ALLOW_LIST['contact.archived'] ?? [];
const MSG_LOAD_FAILED = 'Failed to load contacts';

const PRIMARY_INDEX = 'Contact_one_primary_per_account';
const EMAIL_INDEX_PART = 'normalizedEmail';

const USER_REF_SELECT = { id: true, name: true, isActive: true } as const;

const ACCOUNT_SELECT = {
  id: true,
  name: true,
  status: true,
  archivedAt: true,
  ownerId: true,
} as const;

const LIST_INCLUDE = {
  owner: { select: PERSON_REF_SELECT },
  account: { select: ACCOUNT_SELECT },
  tags: {
    select: { tag: { select: { id: true, name: true, color: true } } },
    orderBy: { tag: { name: 'asc' } },
  },
} satisfies Prisma.ContactInclude;

const DETAIL_INCLUDE = {
  ...LIST_INCLUDE,
  createdBy: { select: USER_REF_SELECT },
} satisfies Prisma.ContactInclude;

type ListRecord = Prisma.ContactGetPayload<{ include: typeof LIST_INCLUDE }>;
type DetailRecord = Prisma.ContactGetPayload<{
  include: typeof DETAIL_INCLUDE;
}>;
type AccountRow = NonNullable<ListRecord['account']>;
type ContactDb = Pick<Prisma.TransactionClient, 'contact'>;

const NAME_ORDER: Prisma.ContactOrderByWithRelationInput[] = [
  { firstName: 'asc' },
  { lastName: 'asc' },
];

const SORT_MAP: Record<ContactSort, Prisma.ContactOrderByWithRelationInput[]> =
  {
    name: NAME_ORDER,
    '-name': [{ firstName: 'desc' }, { lastName: 'desc' }],
    updatedAt: [{ updatedAt: 'asc' }],
    '-updatedAt': [{ updatedAt: 'desc' }],
    createdAt: [{ createdAt: 'asc' }],
    '-createdAt': [{ createdAt: 'desc' }],
    role: [{ isPrimary: 'desc' }, { isBillingContact: 'desc' }, ...NAME_ORDER],
  };

function fullName(firstName: string, lastName: string | null): string {
  return lastName ? `${firstName} ${lastName}` : firstName;
}

/** Most contacts the send dialog lists. */
const EMAIL_OPTIONS_MAX = 50;

@Injectable()
export class ContactsService implements OwnedRecords, RecordAccess {
  private readonly logger = new Logger(ContactsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly accounts: AccountsService,
    private readonly tags: TagsService,
    private readonly users: UsersService,
    private readonly audit: AuditService,
  ) {}

  async reassign(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    records: RecordOwner[],
    newOwnerId: string,
    via: Via,
  ): Promise<RecordMove> {
    const candidates = records.filter(
      (record) => record.ownerId !== newOwnerId,
    );
    const written =
      candidates.length === 0
        ? []
        : await tx.contact.updateManyAndReturn({
            where: { ...this.scopeWhere(user), OR: candidates },
            data: { ownerId: newOwnerId, updatedAt: new Date() },
            select: { id: true },
          });
    const movedIds = new Set(written.map((row) => row.id));
    const moved = records
      .filter(({ id }) => movedIds.has(id))
      .map(({ id, ownerId }) => ({ id, fromOwnerId: ownerId }));
    const missed = records.filter(({ id }) => !movedIds.has(id));
    const visible =
      missed.length === 0
        ? []
        : await tx.contact.findMany({
            where: {
              ...this.scopeWhere(user),
              id: { in: missed.map(({ id }) => id) },
            },
            select: { id: true, ownerId: true },
          });
    await this.recordMoves(tx, user, moved, newOwnerId, via);
    return { moved, skipped: classifySkipped(missed, visible, newOwnerId) };
  }

  async ownedIds(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    ownerId: string,
    limit: number,
  ): Promise<string[]> {
    const rows = await tx.contact.findMany({
      where: { ...this.scopeWhere(user), AND: { ownerId } },
      orderBy: { id: 'asc' },
      take: limit,
      select: { id: true },
    });
    return rows.map(({ id }) => id);
  }

  countOwned(
    db: Prisma.TransactionClient,
    user: AuthUser,
    ownerId: string,
  ): Promise<number> {
    return db.contact.count({
      where: { ...this.scopeWhere(user), AND: { ownerId } },
    });
  }

  private recordMoves(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    moved: MovedRecord[],
    newOwnerId: string,
    via: Via,
  ): Promise<void> {
    return this.audit.record(
      tx,
      user,
      moved.map(({ id, fromOwnerId }) => ({
        action: 'contact.reassigned',
        entityId: id,
        before: { ownerId: fromOwnerId },
        after: { ownerId: newOwnerId, via },
      })),
    );
  }

  /**
   * Locks the contact row inside the user's tenant and scope; 404 otherwise.
   * `update` (FOR UPDATE) is for writes to the contact; `change` (FOR NO KEY
   * UPDATE) is for things that hang on it, such as activities.
   */
  private async lockForAudit(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    id: string,
    mode: 'update' | 'change' = 'update',
  ): Promise<{ archivedAt: Date | null }> {
    const owners = scopeUserIds(user, MODULE);
    if (owners?.length === 0) throw new NotFoundException(MSG_NOT_FOUND);
    const scope =
      owners === null
        ? Prisma.empty
        : Prisma.sql`AND "ownerId" IN (${Prisma.join(owners.map((owner) => Prisma.sql`${owner}::uuid`))})`;
    const lock =
      mode === 'update'
        ? Prisma.sql`FOR UPDATE`
        : Prisma.sql`FOR NO KEY UPDATE`;
    const [found] = await tx.$queryRaw<{ archivedAt: Date | null }[]>`
      SELECT "archivedAt" FROM "Contact" WHERE "id" = ${id}::uuid
        AND "companyId" = ${user.companyId}::uuid ${scope} ${lock}`;
    if (!found) throw new NotFoundException(MSG_NOT_FOUND);
    return found;
  }

  // --- for documents (quotations, plan 19, 5.8) --------------------------------

  /**
   * Contacts of the company (account) the reader may see, not archived, with
   * an email: primary first, then billing, then by name; at most 50. Without
   * CONTACTS view the list is empty.
   */
  async emailOptions(
    user: AuthUser,
    accountId: string,
  ): Promise<ContactEmailOption[]> {
    if (!hasPermission(user, MODULE, 'view')) return [];
    try {
      const rows = await this.prisma.contact.findMany({
        where: {
          ...this.scopeWhere(user),
          accountId,
          archivedAt: null,
          email: { not: null },
        },
        orderBy: [
          { isPrimary: 'desc' },
          { isBillingContact: 'desc' },
          { firstName: 'asc' },
          { lastName: 'asc' },
          { id: 'asc' },
        ],
        take: EMAIL_OPTIONS_MAX,
        select: {
          id: true,
          firstName: true,
          lastName: true,
          email: true,
          isPrimary: true,
          isBillingContact: true,
        },
      });
      return rows.flatMap((row) =>
        row.email === null
          ? []
          : [
              {
                id: row.id,
                name: fullName(row.firstName, row.lastName),
                email: row.email,
                isPrimary: row.isPrimary,
                isBillingContact: row.isBillingContact,
              },
            ],
      );
    } catch (error) {
      throw this.fail('emailOptions', error, MSG_LOAD_FAILED);
    }
  }

  // --- for client setup (plan 21, 5.2 and 5.6) ---------------------------------

  /**
   * The company's contacts the reader may see (not archived, at most 100),
   * primary first, then billing; and how many billing contacts they may not
   * see. Without CONTACTS view the list is empty and every billing contact is
   * hidden. Names and emails of hidden contacts never leave this method.
   */
  async billingContactsOf(
    db: Pick<Prisma.TransactionClient, 'contact'>,
    user: AuthUser,
    accountId: string,
  ): Promise<BillingContactsView> {
    try {
      const own = { companyId: user.companyId, accountId, archivedAt: null };
      const canView = hasPermission(user, MODULE, 'view');
      const [rows, billing, visibleBilling] = await Promise.all([
        canView
          ? db.contact.findMany({
              where: { ...this.scopeWhere(user), accountId, archivedAt: null },
              orderBy: [
                { isPrimary: 'desc' },
                { isBillingContact: 'desc' },
                { firstName: 'asc' },
                { lastName: 'asc' },
                { id: 'asc' },
              ],
              take: BILLING_CONTACTS_MAX,
              select: {
                id: true,
                firstName: true,
                lastName: true,
                email: true,
                isPrimary: true,
                isBillingContact: true,
              },
            })
          : [],
        db.contact.count({ where: { ...own, isBillingContact: true } }),
        canView
          ? db.contact.count({
              where: {
                ...this.scopeWhere(user),
                accountId,
                archivedAt: null,
                isBillingContact: true,
              },
            })
          : 0,
      ]);
      return {
        contacts: rows.map((row) => ({
          id: row.id,
          name: fullName(row.firstName, row.lastName),
          email: row.email,
          isPrimary: row.isPrimary,
          isBillingContact: row.isBillingContact,
        })),
        hiddenBilling: Math.max(0, billing - visibleBilling),
      };
    } catch (error) {
      throw this.fail('billingContactsOf', error, MSG_LOAD_FAILED);
    }
  }

  /**
   * Inside the client setup transaction (plan 21, 5.6): ticks `ids` as the
   * company's billing contacts and unticks the other contacts the reader may
   * see. Contacts the reader cannot see keep their ticks. No CONTACTS edit is
   * needed: the ticks are part of the setup. Locks the company's visible
   * contacts in id order, writes one `contact.updated` audit row for each
   * that changed, then checks that the company still has a billing contact
   * with an email, counting the hidden ones. 400 on `billingContactIds`.
   */
  async setBillingContactsWithin(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    accountId: string,
    ids: readonly string[],
  ): Promise<BillingContactChange> {
    const wanted = [...new Set(ids)];
    const owners = hasPermission(user, MODULE, 'view')
      ? scopeUserIds(user, MODULE)
      : [];
    if (owners?.length === 0) {
      if (wanted.length > 0) {
        throw fieldError('billingContactIds', MSG_CHOOSE_CONTACTS);
      }
      throw fieldError('billingContactIds', MSG_NEEDS_EMAIL);
    }
    const scope =
      owners === null
        ? Prisma.empty
        : Prisma.sql`AND "ownerId" IN (${Prisma.join(owners.map((owner) => Prisma.sql`${owner}::uuid`))})`;
    const visible = await tx.$queryRaw<
      { id: string; isBillingContact: boolean }[]
    >`
      SELECT "id"::text AS "id", "isBillingContact" FROM "Contact"
      WHERE "companyId" = ${user.companyId}::uuid AND "accountId" = ${accountId}::uuid
        AND "archivedAt" IS NULL ${scope}
      ORDER BY "id" FOR NO KEY UPDATE`;
    const known = new Map(visible.map((row) => [row.id, row.isBillingContact]));
    if (wanted.some((id) => !known.has(id))) {
      throw fieldError('billingContactIds', MSG_CHOOSE_CONTACTS);
    }
    const toTick = wanted.filter((id) => known.get(id) === false);
    const toUntick = visible
      .filter((row) => row.isBillingContact && !wanted.includes(row.id))
      .map((row) => row.id);
    if (toTick.length > 0) {
      await tx.contact.updateMany({
        where: { id: { in: toTick }, companyId: user.companyId, accountId },
        data: { isBillingContact: true },
      });
    }
    if (toUntick.length > 0) {
      await tx.contact.updateMany({
        where: { id: { in: toUntick }, companyId: user.companyId, accountId },
        data: { isBillingContact: false },
      });
    }
    const rows = [
      ...toTick.map((id) => ({ id, from: false, to: true })),
      ...toUntick.map((id) => ({ id, from: true, to: false })),
    ];
    if (rows.length > 0) {
      await this.audit.record(
        tx,
        user,
        rows.map((row) => ({
          action: 'contact.updated' as const,
          entityId: row.id,
          before: { isBillingContact: row.from },
          after: { isBillingContact: row.to },
        })),
      );
    }
    const withEmail = await tx.contact.count({
      where: {
        companyId: user.companyId,
        accountId,
        archivedAt: null,
        isBillingContact: true,
        email: { not: null },
      },
    });
    if (withEmail === 0) {
      throw fieldError('billingContactIds', MSG_NEEDS_EMAIL);
    }
    return {
      before: visible
        .filter((row) => row.isBillingContact)
        .map((row) => row.id)
        .sort(),
      after: [...wanted].sort(),
    };
  }

  /**
   * For the system (plan 20, 5.8): the contacts in `ids` that still belong to
   * this company record, are not archived and have an email, in the order of
   * `ids`. No user scope, because the system acts; never call it with ids a
   * caller chose.
   */
  async emailsFor(
    companyId: string,
    accountId: string,
    ids: readonly string[],
  ): Promise<{ id: string; name: string; email: string }[]> {
    if (ids.length === 0) return [];
    try {
      const rows = await this.prisma.contact.findMany({
        where: {
          companyId,
          accountId,
          id: { in: [...ids] },
          archivedAt: null,
          email: { not: null },
        },
        select: { id: true, firstName: true, lastName: true, email: true },
      });
      return ids.flatMap((id) => {
        const row = rows.find((entry) => entry.id === id);
        return row === undefined || row.email === null
          ? []
          : [
              {
                id: row.id,
                name: fullName(row.firstName, row.lastName),
                email: row.email,
              },
            ];
      });
    } catch (error) {
      throw this.fail('emailsFor', error, MSG_LOAD_FAILED);
    }
  }

  /**
   * For the system (plan 23, 5.1): one contact as a reminder recipient, or
   * null when it is not in this company. No user scope, because the system
   * acts; the reminder resolver decides whether it still qualifies.
   */
  async reminderRecipientFor(
    companyId: string,
    contactId: string,
  ): Promise<{
    id: string;
    accountId: string | null;
    name: string;
    email: string | null;
    isBillingContact: boolean;
    isDocumentsContact: boolean;
    isPrimary: boolean;
    archived: boolean;
  } | null> {
    try {
      const row = await this.prisma.contact.findFirst({
        where: { id: contactId, companyId },
        select: {
          id: true,
          accountId: true,
          firstName: true,
          lastName: true,
          email: true,
          isBillingContact: true,
          isDocumentsContact: true,
          isPrimary: true,
          archivedAt: true,
        },
      });
      if (row === null) return null;
      return {
        id: row.id,
        accountId: row.accountId,
        name: fullName(row.firstName, row.lastName),
        email: row.email,
        isBillingContact: row.isBillingContact,
        isDocumentsContact: row.isDocumentsContact,
        isPrimary: row.isPrimary,
        archived: row.archivedAt !== null,
      };
    } catch (error) {
      throw this.fail('reminderRecipientFor', error, MSG_LOAD_FAILED);
    }
  }

  /**
   * For the system (plan 23, 5.2): the contacts of an account that a payment
   * reminder goes to: its billing contacts with an email address, at most
   * `limit`; when none is marked, its primary contact if that has an email.
   * Not archived. Ordered by id so the list is stable.
   */
  async reminderContactIds(
    companyId: string,
    accountId: string,
    limit: number,
  ): Promise<string[]> {
    try {
      const base = {
        companyId,
        accountId,
        archivedAt: null,
        email: { not: null },
      } satisfies Prisma.ContactWhereInput;
      const billing = await this.prisma.contact.findMany({
        where: { ...base, isBillingContact: true },
        orderBy: { id: 'asc' },
        take: limit,
        select: { id: true },
      });
      if (billing.length > 0) return billing.map((row) => row.id);
      const primary = await this.prisma.contact.findFirst({
        where: { ...base, isPrimary: true },
        orderBy: { id: 'asc' },
        select: { id: true },
      });
      return primary === null ? [] : [primary.id];
    } catch (error) {
      throw this.fail('reminderContactIds', error, MSG_LOAD_FAILED);
    }
  }

  /**
   * For the system (plan 25, 5.10): the contacts of an account that a document
   * request goes to: those marked "Sends documents" with an email address, at
   * most `limit`; when none is marked, its primary contact if that has an
   * email. Billing contacts are not used. Not archived. Ordered by id so the
   * list is stable. No user scope, because the system acts.
   */
  async documentContactIds(
    companyId: string,
    accountId: string,
    limit: number,
  ): Promise<string[]> {
    return (await this.documentContactsOf(companyId, accountId, limit)).ids;
  }

  /** As `documentContactIds`, and whether they are the marked ones (false: the primary contact is used). */
  async documentContactsOf(
    companyId: string,
    accountId: string,
    limit: number,
  ): Promise<{ ids: string[]; marked: boolean }> {
    try {
      const base = {
        companyId,
        accountId,
        archivedAt: null,
        email: { not: null },
      } satisfies Prisma.ContactWhereInput;
      const marked = await this.prisma.contact.findMany({
        where: { ...base, isDocumentsContact: true },
        orderBy: { id: 'asc' },
        take: limit,
        select: { id: true },
      });
      if (marked.length > 0) {
        return { ids: marked.map((row) => row.id), marked: true };
      }
      const primary = await this.prisma.contact.findFirst({
        where: { ...base, isPrimary: true },
        orderBy: { id: 'asc' },
        select: { id: true },
      });
      return { ids: primary === null ? [] : [primary.id], marked: false };
    } catch (error) {
      throw this.fail('documentContactIds', error, MSG_LOAD_FAILED);
    }
  }

  /** The name of a contact the reader may see; null otherwise (never reveals a hidden one). */
  async visibleName(user: AuthUser, id: string): Promise<string | null> {
    if (!hasPermission(user, MODULE, 'view')) return null;
    try {
      const row = await this.prisma.contact.findFirst({
        where: { id, ...this.scopeWhere(user) },
        select: { firstName: true, lastName: true },
      });
      return row === null ? null : fullName(row.firstName, row.lastName);
    } catch (error) {
      throw this.fail('visibleName', error, MSG_LOAD_FAILED);
    }
  }

  // --- RecordAccess (activities hang on contacts through this) ---------------

  /** Where-fragment of the contacts the reader may see; null without view. */
  viewWhere(user: AuthUser): Prisma.ContactWhereInput | null {
    return hasPermission(user, MODULE, 'view') ? this.scopeWhere(user) : null;
  }

  async assertCanView(
    user: AuthUser,
    id: string,
  ): Promise<{ readOnly: boolean; ownerId: string }> {
    if (!hasPermission(user, MODULE, 'view')) {
      throw new ForbiddenException(FORBIDDEN_MESSAGE);
    }
    try {
      const row = await this.prisma.contact.findFirst({
        where: { id, ...this.scopeWhere(user) },
        select: { archivedAt: true, ownerId: true },
      });
      if (!row) throw new NotFoundException(MSG_NOT_FOUND);
      return { readOnly: row.archivedAt !== null, ownerId: row.ownerId };
    } catch (error) {
      throw this.fail('assertCanView', error, MSG_LOAD_FAILED);
    }
  }

  async lockForChange(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    id: string,
  ): Promise<void> {
    if (!hasPermission(user, MODULE, 'edit')) {
      throw new ForbiddenException(FORBIDDEN_MESSAGE);
    }
    const row = await this.lockForAudit(tx, user, id, 'change');
    if (row.archivedAt !== null) {
      throw new ConflictException(MSG_ARCHIVED_READONLY);
    }
  }

  /** See `RecordAccess.lockForFollowUp`: no permission check. */
  async lockForFollowUp(
    tx: Prisma.TransactionClient,
    companyId: string,
    id: string,
  ): Promise<{ ownerId: string; readOnly: boolean } | null> {
    const [row] = await tx.$queryRaw<
      { ownerId: string; archivedAt: Date | null }[]
    >`
      SELECT "ownerId"::text AS "ownerId", "archivedAt" FROM "Contact"
      WHERE "id" = ${id}::uuid AND "companyId" = ${companyId}::uuid
      FOR NO KEY UPDATE`;
    return row
      ? { ownerId: row.ownerId, readOnly: row.archivedAt !== null }
      : null;
  }

  /**
   * For other modules (deals) that link a record to a contact. CONTACTS view,
   * in scope, active and a contact of `accountId`; locked FOR SHARE so it
   * cannot be archived before the link is saved. Else 400 on primaryContactId
   * with one message that names nobody.
   */
  async lockForLink(
    tx: Pick<Prisma.TransactionClient, '$queryRaw'>,
    user: AuthUser,
    contactId: string,
    accountId: string,
  ): Promise<{ id: string }> {
    const owners = scopeUserIds(user, MODULE);
    if (!hasPermission(user, MODULE, 'view') || owners?.length === 0) {
      throw fieldError('primaryContactId', MSG_LINK_INVALID);
    }
    const scope =
      owners === null
        ? Prisma.empty
        : Prisma.sql`AND "ownerId" IN (${Prisma.join(owners.map((owner) => Prisma.sql`${owner}::uuid`))})`;
    const found = await tx.$queryRaw<{ id: string }[]>`
      SELECT "id"::text AS "id" FROM "Contact"
      WHERE "id" = ${contactId}::uuid AND "companyId" = ${user.companyId}::uuid
        AND "accountId" = ${accountId}::uuid AND "archivedAt" IS NULL ${scope}
      FOR SHARE`;
    if (found.length === 0) {
      throw fieldError('primaryContactId', MSG_LINK_INVALID);
    }
    return { id: contactId };
  }

  /** Contact names for History, only for contacts the reader can see. */
  async resolveHistoryNames(
    user: AuthUser,
    ids: string[],
  ): Promise<Map<string, string>> {
    if (!hasPermission(user, MODULE, 'view')) return new Map();
    const rows = await this.prisma.contact.findMany({
      where: { ...this.scopeWhere(user), id: { in: ids } },
      select: { id: true, firstName: true, lastName: true },
    });
    return new Map(
      rows.map(({ id, firstName, lastName }) => [
        id,
        fullName(firstName, lastName),
      ]),
    );
  }

  async reassignWithAccounts(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    accounts: MovedRecord[],
    newOwnerId: string,
  ): Promise<MovedRecord[]> {
    if (accounts.length === 0) return [];
    const oldOwners = new Map(
      accounts.map(({ id, fromOwnerId }) => [id, fromOwnerId]),
    );
    const rows = await tx.contact.updateManyAndReturn({
      where: {
        ...this.scopeWhere(user),
        OR: accounts.map(({ id, fromOwnerId }) => ({
          accountId: id,
          ownerId: fromOwnerId,
        })),
      },
      data: { ownerId: newOwnerId, updatedAt: new Date() },
      select: { id: true, accountId: true },
    });
    const moved = rows.map(({ id, accountId }) => {
      const fromOwnerId =
        accountId === null ? undefined : oldOwners.get(accountId);
      if (fromOwnerId === undefined)
        throw new Error('Moved contact has no matching company');
      return { id, fromOwnerId };
    });
    await this.recordMoves(tx, user, moved, newOwnerId, 'COMPANY');
    return moved;
  }

  // --- reads ---------------------------------------------------------------

  /** The list's scope, archived rule, filters and search: one code path for the list and its export. */
  private listWhere(
    user: AuthUser,
    query: ListContactsDto,
  ): Prisma.ContactWhereInput {
    const and: Prisma.ContactWhereInput[] = [
      query.archived ? { archivedAt: { not: null } } : { archivedAt: null },
    ];
    if (query.ownerIds?.length) and.push({ ownerId: { in: query.ownerIds } });
    if (query.tagIds?.length) {
      and.push({ tags: { some: { tagId: { in: query.tagIds } } } });
    }
    if (query.roles?.length) {
      and.push({
        OR: query.roles.map((role): Prisma.ContactWhereInput =>
          role === 'PRIMARY' ? { isPrimary: true } : { isBillingContact: true },
        ),
      });
    }

    // Company filter: chosen companies OR "no company". A company the user
    // cannot see matches nothing, never a hint.
    const accountOr: Prisma.ContactWhereInput[] = [];
    if (query.accountIds?.length && this.canSeeAccounts(user)) {
      accountOr.push({
        accountId: { in: query.accountIds },
        account: { is: this.visibleAccountWhere(user) },
      });
    }
    if (query.noAccount) accountOr.push({ accountId: null });
    if (accountOr.length > 0) {
      and.push({ OR: accountOr });
    } else if (query.accountIds?.length) {
      and.push({ id: { in: [] } });
    }

    if (query.search) and.push(...this.searchClauses(user, query.search));

    return {
      ...this.scopeWhere(user),
      AND: and,
    };
  }

  async list(
    user: AuthUser,
    query: ListContactsDto,
  ): Promise<Paginated<ContactSummary>> {
    const where = this.listWhere(user, query);
    try {
      const [total, rows] = await Promise.all([
        this.prisma.contact.count({ where }),
        this.prisma.contact.findMany({
          where,
          orderBy: [...SORT_MAP[query.sort], { id: 'asc' }],
          skip: (query.page - 1) * query.limit,
          take: query.limit,
          include: LIST_INCLUDE,
        }),
      ]);
      return {
        items: rows.map((row) => this.toSummary(user, row)),
        total,
        page: query.page,
        limit: query.limit,
      };
    } catch (error) {
      throw this.fail('list', error, MSG_LOAD_FAILED);
    }
  }

  // --- export (plan 27, B2) ---------------------------------------------------

  /** The list's where-clause with the selected ids ANDed on; ids only narrow. */
  private exportWhere(
    user: AuthUser,
    query: ExportContactsDto,
  ): Prisma.ContactWhereInput {
    const where = this.listWhere(user, query);
    return query.ids === undefined
      ? where
      : { AND: [where, { id: { in: query.ids } }] };
  }

  async exportCount(
    user: AuthUser,
    query: ExportContactsDto,
  ): Promise<ExportCount> {
    assertCanExport(user, MODULE);
    const where = this.exportWhere(user, query);
    return countExport({ logger: this.logger }, user, CONTACT_EXPORT_SPEC, () =>
      this.prisma.contact.count({ where }),
    );
  }

  async exportFile(
    user: AuthUser,
    query: ExportContactsDto,
  ): Promise<ExportFile> {
    assertCanExport(user, MODULE);
    const where = this.exportWhere(user, query);
    return runExport(
      { prisma: this.prisma, audit: this.audit, logger: this.logger },
      {
        user,
        spec: CONTACT_EXPORT_SPEC,
        query,
        reader: {
          count: (db) => db.contact.count({ where }),
          page: async (db, skip, take) => {
            const rows = await db.contact.findMany({
              where,
              orderBy: [...SORT_MAP[query.sort], { id: 'asc' }],
              skip,
              take,
              include: LIST_INCLUDE,
            });
            return rows.map((row) => this.toSummary(user, row));
          },
        },
        describeFilters: () =>
          describeContactFilters(query, {
            users: (ids) => this.users.namesByIds(user, MODULE, ids),
            tags: (ids) => this.tags.namesByIds(user, ids),
            accounts: (ids) => this.accounts.namesByIds(user, ids),
          }),
        search: query.search ?? null,
        sortedBy: sortInWords(query.sort),
      },
    );
  }

  /**
   * Global search (plan 27): the list's scope, archived rule and search
   * clauses. The company name shows, and matches, only for a visible company.
   * Null without CONTACTS view, so the group is left out.
   */
  async searchCandidates(
    user: AuthUser,
    q: string,
    take: number,
  ): Promise<SearchCandidate[] | null> {
    if (!hasPermission(user, MODULE, 'view')) return null;
    const base: Prisma.ContactWhereInput = {
      ...this.scopeWhere(user),
      archivedAt: null,
    };
    const [prefix, matches] = await Promise.all([
      this.prisma.contact.findMany({
        where: {
          AND: [
            base,
            {
              OR: [
                { firstName: { startsWith: q, mode: 'insensitive' } },
                { lastName: { startsWith: q, mode: 'insensitive' } },
              ],
            },
          ],
        },
        orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
        take,
        include: LIST_INCLUDE,
      }),
      this.prisma.contact.findMany({
        where: { AND: [base, ...this.searchClauses(user, q)] },
        orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
        take: SEARCH_CANDIDATES,
        include: LIST_INCLUDE,
      }),
    ]);
    return mergeById(prefix, matches).map((row) => {
      const company = this.resolveAccount(user, row.account).account;
      const name = fullName(row.firstName, row.lastName);
      return {
        hit: {
          kind: 'CONTACT',
          id: row.id,
          title: name,
          subtitle: company?.name ?? null,
          detail: row.email ?? row.phone,
          status: null,
          archived: false,
        },
        matchText: [
          name,
          row.firstName,
          row.lastName,
          row.email,
          row.normalizedPhone,
          row.phone,
          company?.name ?? null,
        ]
          .filter((text): text is string => text !== null)
          .map((text) => text.toLowerCase()),
        updatedAt: row.updatedAt,
      };
    });
  }

  async get(user: AuthUser, id: string): Promise<ContactDetail> {
    try {
      return await this.loadDetail(this.prisma, user, id);
    } catch (error) {
      throw this.fail('get', error, MSG_LOAD_FAILED);
    }
  }

  async duplicates(
    user: AuthUser,
    query: CheckContactDuplicatesDto,
  ): Promise<ContactDuplicates> {
    if (!query.email && !query.phone && !(query.firstName && query.accountId)) {
      throw new BadRequestException(MSG_DUP_EMPTY);
    }
    // Unusable email or phone is ignored, not rejected.
    const email =
      query.email && isEmail(query.email, { allow_utf8_local_part: false })
        ? query.email.toLowerCase()
        : null;
    const phoneResult = query.phone ? normalizePhone(query.phone) : null;
    const phone = phoneResult?.valid ? phoneResult.e164 : null;
    const nameAccountId =
      query.firstName && query.accountId && this.canSeeAccounts(user)
        ? query.accountId
        : null;
    const firstName = query.firstName?.toLowerCase() ?? '';
    const lastName = query.lastName?.toLowerCase() ?? '';

    const or: Prisma.ContactWhereInput[] = [];
    if (email !== null) or.push({ normalizedEmail: email });
    if (phone !== null) or.push({ normalizedPhone: phone });
    if (nameAccountId !== null) {
      // The relation filter keeps a hidden company out of the name check.
      or.push({
        accountId: nameAccountId,
        account: { is: this.visibleAccountWhere(user) },
        firstName: { equals: query.firstName, mode: 'insensitive' },
        lastName: lastName
          ? { equals: query.lastName, mode: 'insensitive' }
          : null,
      });
    }
    if (or.length === 0) return { matches: [], hiddenCount: 0 };

    const base: Prisma.ContactWhereInput = {
      companyId: user.companyId,
      ...(query.excludeId ? { id: { not: query.excludeId } } : {}),
      OR: or,
    };
    const visibleIds = scopeUserIds(user, MODULE);

    try {
      const [rows, hiddenCount] = await Promise.all([
        this.prisma.contact.findMany({
          where: { ...base, ...ownerScope(user, MODULE, 'ownerId') },
          orderBy: [...NAME_ORDER, { id: 'asc' }],
          take: CONTACT_DUPLICATES_MAX,
          include: LIST_INCLUDE,
        }),
        visibleIds === null
          ? Promise.resolve(0)
          : this.prisma.contact.count({
              where: { ...base, ownerId: { notIn: visibleIds } },
            }),
      ]);
      const matches: ContactDuplicateMatch[] = rows.map((row) => {
        const reasons: ContactDuplicateReason[] = [];
        if (email !== null && row.normalizedEmail === email) {
          reasons.push('EMAIL');
        }
        if (phone !== null && row.normalizedPhone === phone) {
          reasons.push('PHONE');
        }
        if (
          nameAccountId !== null &&
          row.accountId === nameAccountId &&
          row.firstName.toLowerCase() === firstName &&
          (row.lastName ?? '').toLowerCase() === lastName
        ) {
          reasons.push('NAME');
        }
        return {
          id: row.id,
          name: fullName(row.firstName, row.lastName),
          archived: row.archivedAt !== null,
          account: this.resolveAccount(user, row.account).account,
          owner: row.owner,
          reasons,
        };
      });
      return { matches, hiddenCount };
    } catch (error) {
      throw this.fail('duplicates', error, MSG_LOAD_FAILED);
    }
  }

  // --- writes --------------------------------------------------------------

  async create(user: AuthUser, dto: CreateContactDto): Promise<ContactDetail> {
    try {
      return await this.prisma.$transaction(
        (tx) => this.createWithin(tx, user, dto),
        DEFAULT_TX_OPTIONS,
      );
    } catch (error) {
      throw this.fail('create', error, MSG_SAVE_FAILED);
    }
  }

  /**
   * Body of create, for callers that already hold a transaction (conversion).
   * Throws plain HttpExceptions for the planned cases; unique violations from
   * the database are raw Prisma errors the caller must map.
   */
  async createWithin(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    dto: CreateContactDto,
    assigneeId?: string,
  ): Promise<ContactDetail> {
    const created = await this.insertWithin(tx, user, dto, assigneeId);
    if (assigneeId === undefined) {
      this.logger.log(
        `[contacts:create] actor=${user.id} contact=${created.id} changes=${this.providedFields(dto).join(',')}${created.demotedId ? ` demoted=${created.demotedId}` : ''}`,
      );
    }
    return this.loadDetail(tx, user, created.id);
  }

  /**
   * One contact from an import file (plan 27, 5.6): the same checks, row and
   * `contact.created` audit row as the create form, with the import's id on
   * the audit row. `assigneeId` is given only when the file or the import's
   * "Assign to" names someone (the caller has locked them); without it the
   * contact follows its company's owner, as on the form.
   */
  async importWithin(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    dto: CreateContactDto,
    assigneeId: string | undefined,
    importJobId: string,
  ): Promise<void> {
    await this.insertWithin(tx, user, dto, assigneeId, importJobId);
  }

  private async insertWithin(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    dto: CreateContactDto,
    assigneeId?: string,
    importJobId?: string,
  ): Promise<{ id: string; demotedId: string | null }> {
    const phone = this.resolvePhone(dto.phone);
    const email = dto.email ?? null;
    const accountId = dto.accountId ?? null;
    const isPrimary = dto.isPrimary === true;
    const isBillingContact = dto.isBillingContact === true;
    const isDocumentsContact = dto.isDocumentsContact === true;
    if (
      (isPrimary || isBillingContact || isDocumentsContact) &&
      accountId === null
    ) {
      throw fieldError('accountId', MSG_NEEDS_ACCOUNT);
    }

    let ownerId = assigneeId ?? user.id;
    if (accountId !== null) {
      const target = await this.accounts.lockForLink(tx, user, accountId);
      const contactIds = scopeUserIds(user, MODULE);
      if (
        assigneeId === undefined &&
        target.ownerActive &&
        (contactIds === null || contactIds.includes(target.ownerId))
      ) {
        ownerId = target.ownerId;
      }
    }
    const demotedId =
      isPrimary && accountId !== null
        ? await this.replacePrimary(tx, user, accountId, null)
        : null;

    const created = await tx.contact.create({
      data: {
        companyId: user.companyId,
        ownerId,
        createdById: user.id,
        accountId,
        firstName: dto.firstName,
        lastName: dto.lastName ?? null,
        jobTitle: dto.jobTitle ?? null,
        email,
        normalizedEmail: email === null ? null : email.toLowerCase(),
        phone,
        normalizedPhone: phone,
        isPrimary,
        isBillingContact,
        isDocumentsContact,
      },
      select: { id: true },
    });
    if (dto.tagIds !== undefined || dto.tagNames !== undefined) {
      await this.tags.replaceLinks(
        tx,
        user,
        { contactId: created.id },
        { tagIds: dto.tagIds, tagNames: dto.tagNames },
      );
    }
    await this.audit.record(tx, user, [
      {
        action: 'contact.created',
        entityId: created.id,
        after:
          importJobId === undefined ? { ownerId } : { ownerId, importJobId },
      },
    ]);
    return { id: created.id, demotedId };
  }

  async conversionRef(
    db: ContactDb,
    user: AuthUser,
    id: string,
  ): Promise<ConversionRef | null> {
    if (!hasPermission(user, MODULE, 'view')) return null;
    const row = await db.contact.findFirst({
      where: { id, ...this.scopeWhere(user) },
      select: { id: true, firstName: true, lastName: true },
    });
    return row
      ? { id: row.id, name: fullName(row.firstName, row.lastName) }
      : null;
  }

  async useForConversion(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    id: string,
    accountId: string,
  ): Promise<void> {
    if (!hasPermission(user, MODULE, 'view'))
      throw new NotFoundException(MSG_NOT_FOUND);
    await this.lockForAudit(tx, user, id);
    const contact = await tx.contact.findFirst({
      where: { id, ...this.scopeWhere(user), archivedAt: null },
      select: { accountId: true },
    });
    if (!contact) throw new NotFoundException(MSG_NOT_FOUND);
    if (contact.accountId === accountId) return;
    if (contact.accountId !== null) {
      throw fieldError(
        'contactId',
        'Choose a contact at this company or an independent contact',
      );
    }
    if (!hasPermission(user, MODULE, 'edit'))
      throw new ForbiddenException(FORBIDDEN_MESSAGE);
    await tx.contact.updateMany({
      where: {
        id,
        ...this.scopeWhere(user),
        accountId: null,
        archivedAt: null,
      },
      data: { accountId },
    });
    await this.audit.record(tx, user, [
      {
        action: 'contact.updated',
        entityId: id,
        before: { accountId: null },
        after: { accountId },
      },
    ]);
  }

  async update(
    user: AuthUser,
    id: string,
    dto: UpdateContactDto,
  ): Promise<ContactDetail> {
    const tagsSent = dto.tagIds !== undefined || dto.tagNames !== undefined;
    try {
      return await this.prisma.$transaction(async (tx) => {
        const existing = await tx.contact.findFirst({
          where: { id, ...this.scopeWhere(user) },
          select: {
            id: true,
            accountId: true,
            archivedAt: true,
            isPrimary: true,
            isBillingContact: true,
            isDocumentsContact: true,
          },
        });
        if (!existing) throw new NotFoundException(MSG_NOT_FOUND);
        if (existing.archivedAt !== null) {
          throw new ConflictException(MSG_ARCHIVED_READONLY);
        }

        const data: Prisma.ContactUncheckedUpdateManyInput = {};
        const changes: string[] = [];

        if (dto.firstName !== undefined) {
          data.firstName = dto.firstName;
          changes.push('firstName');
        }
        if (dto.lastName !== undefined) {
          data.lastName = dto.lastName;
          changes.push('lastName');
        }
        if (dto.jobTitle !== undefined) {
          data.jobTitle = dto.jobTitle;
          changes.push('jobTitle');
        }
        if (dto.email !== undefined) {
          data.email = dto.email;
          data.normalizedEmail =
            dto.email === null ? null : dto.email.toLowerCase();
          changes.push('email');
        }
        if (dto.phone !== undefined) {
          const phone = this.resolvePhone(dto.phone);
          data.phone = phone;
          data.normalizedPhone = phone;
          changes.push('phone');
        }

        const targetAccountId =
          dto.accountId === undefined ? existing.accountId : dto.accountId;
        const accountChanged = targetAccountId !== existing.accountId;
        const wantsPrimary = dto.isPrimary === true;
        const wantsBilling = dto.isBillingContact === true;
        const wantsDocuments = dto.isDocumentsContact === true;
        if (
          (wantsPrimary || wantsBilling || wantsDocuments) &&
          targetAccountId === null
        ) {
          throw fieldError('accountId', MSG_NEEDS_ACCOUNT);
        }

        let demotedId: string | null = null;
        if (
          targetAccountId !== null &&
          (accountChanged || wantsPrimary || wantsBilling || wantsDocuments)
        ) {
          await this.accounts.lockForLink(
            tx,
            user,
            targetAccountId,
            accountChanged && existing.accountId !== null
              ? [existing.accountId]
              : [],
          );
        }
        await this.lockForAudit(tx, user, id);
        const before = await tx.contact.findFirst({
          where: { id, ...this.scopeWhere(user) },
          include: LIST_INCLUDE,
        });
        if (!before) throw new NotFoundException(MSG_NOT_FOUND);
        if (before.archivedAt !== null)
          throw new ConflictException(MSG_ARCHIVED_READONLY);
        if (before.accountId !== existing.accountId)
          throw new ConflictException(MSG_CHANGED);

        if (wantsPrimary && targetAccountId !== null) {
          demotedId = await this.replacePrimary(
            tx,
            user,
            targetAccountId,
            existing.id,
          );
        }

        if (accountChanged) {
          data.accountId = targetAccountId;
          changes.push('accountId');
        }
        // Decided from the request, not the pre-lock read: written whenever the
        // company changes or the flag is sent. A move or unlink resets to false
        // unless the request says otherwise (plan 5.5). The accountId guard on
        // the write below rejects a stale read.
        if (accountChanged || dto.isPrimary !== undefined) {
          const next =
            targetAccountId === null ? false : (dto.isPrimary ?? false);
          data.isPrimary = next;
          if (next !== existing.isPrimary) changes.push('isPrimary');
        }
        if (accountChanged || dto.isBillingContact !== undefined) {
          const next =
            targetAccountId === null ? false : (dto.isBillingContact ?? false);
          data.isBillingContact = next;
          if (next !== existing.isBillingContact) {
            changes.push('isBillingContact');
          }
        }
        if (accountChanged || dto.isDocumentsContact !== undefined) {
          const next =
            targetAccountId === null
              ? false
              : (dto.isDocumentsContact ?? false);
          data.isDocumentsContact = next;
          if (next !== existing.isDocumentsContact) {
            changes.push('isDocumentsContact');
          }
        }

        // Guarded write, always run (also locks the row for tags-only edits).
        const written = await tx.contact.updateMany({
          where: {
            id: existing.id,
            ...this.scopeWhere(user),
            archivedAt: null,
            accountId: existing.accountId,
          },
          data: { ...data, updatedAt: new Date() },
        });
        if (written.count === 0) {
          const now = await tx.contact.findFirst({
            where: { id: existing.id, ...this.scopeWhere(user) },
            select: { archivedAt: true },
          });
          if (!now) throw new NotFoundException(MSG_NOT_FOUND);
          throw new ConflictException(
            now.archivedAt !== null ? MSG_ARCHIVED_READONLY : MSG_CHANGED,
          );
        }
        if (tagsSent) {
          await this.tags.replaceLinks(
            tx,
            user,
            { contactId: existing.id },
            { tagIds: dto.tagIds, tagNames: dto.tagNames },
          );
          changes.push('tags');
        }

        const detail = await this.loadDetail(tx, user, id);
        const tagChange = tagsSent
          ? diffTagsById(
              before.tags.map(({ tag }) => tag),
              detail.tags,
            )
          : null;
        const auditChange = diffFields(
          UPDATE_FIELDS,
          { ...before, tags: tagChange?.before },
          { ...data, tags: tagChange?.after },
        );
        if (auditChange)
          await this.audit.record(tx, user, [
            { action: 'contact.updated', entityId: id, ...auditChange },
          ]);
        if (changes.length > 0) {
          this.logger.log(
            `[contacts:update] actor=${user.id} contact=${existing.id} changes=${changes.join(',')}${demotedId ? ` demoted=${demotedId}` : ''}`,
          );
        }
        return detail;
      }, DEFAULT_TX_OPTIONS);
    } catch (error) {
      throw this.fail('update', error, MSG_SAVE_FAILED);
    }
  }

  async archive(user: AuthUser, id: string): Promise<ContactDetail> {
    return this.setArchived(user, id, true);
  }

  async unarchive(user: AuthUser, id: string): Promise<ContactDetail> {
    return this.setArchived(user, id, false);
  }

  // --- undo of a lead conversion (plan 11a) ----------------------------------

  /** As `AccountsService.undoFacts`, for the contact. */
  async undoFacts(
    db: Pick<Prisma.TransactionClient, '$queryRaw' | 'contact'>,
    user: AuthUser,
    ctx: UndoContext,
    lock: boolean,
  ): Promise<ContactUndoFacts> {
    const id = ctx.contactId;
    if (lock) {
      const locked = await db.$queryRaw<{ id: string }[]>`
        SELECT "id" FROM "Contact" WHERE "id" = ${id}::uuid
          AND "companyId" = ${user.companyId}::uuid FOR UPDATE`;
      if (locked.length === 0) throw new ConflictException(MSG_UNDO_GONE);
    }
    const row = await db.contact.findFirst({
      where: { id, companyId: user.companyId },
      select: {
        firstName: true,
        lastName: true,
        ownerId: true,
        accountId: true,
        archivedAt: true,
        updatedAt: true,
        tags: {
          where: { createdAt: { gt: ctx.convertedAt } },
          take: 1,
          select: { id: true },
        },
        _count: {
          select: {
            deals: {
              where: ctx.dealId === null ? {} : { id: { not: ctx.dealId } },
            },
            convertedLeads: { where: { id: { not: ctx.leadId } } },
            activities: { where: notFromLead(ctx.leadId) },
            attachments: { where: notFromLead(ctx.leadId) },
            followUps: true,
          },
        },
      },
    });
    if (!row) throw new ConflictException(MSG_UNDO_GONE);
    const visible =
      hasPermission(user, MODULE, 'view') &&
      isInScope(user, MODULE, row.ownerId);
    const counts = row._count;
    return {
      id,
      visible,
      name: visible ? fullName(row.firstName, row.lastName) : null,
      archived: row.archivedAt !== null,
      changed: row.updatedAt > ctx.convertedAt || row.tags.length > 0,
      accountId: row.accountId,
      otherDeals: counts.deals > 0,
      otherLeads: counts.convertedLeads > 0,
      otherRecords:
        counts.activities > 0 || counts.attachments > 0 || counts.followUps > 0,
    };
  }

  /** As `AccountsService.deleteForUndo`. The audit row carries no email or phone. */
  async deleteForUndo(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    id: string,
    leadId: string,
  ): Promise<void> {
    if (!hasPermission(user, MODULE, 'delete')) {
      throw new ForbiddenException(FORBIDDEN_MESSAGE);
    }
    const row = await tx.contact.findFirst({
      where: { id, ...this.scopeWhere(user) },
      select: { firstName: true, lastName: true, ownerId: true },
    });
    if (!row) throw new ConflictException(MSG_UNDO_GONE);
    const result = await tx.contact.deleteMany({
      where: { id, ...this.scopeWhere(user) },
    });
    if (result.count !== 1) throw new ConflictException(MSG_UNDO_GONE);
    await this.audit.record(tx, user, [
      {
        action: 'contact.deleted',
        entityId: id,
        before: {
          name: fullName(row.firstName, row.lastName),
          ownerId: row.ownerId,
          leadId,
        },
      },
    ]);
  }

  // --- helpers -------------------------------------------------------------

  private async setArchived(
    user: AuthUser,
    id: string,
    archive: boolean,
  ): Promise<ContactDetail> {
    const method = archive ? 'archive' : 'unarchive';
    try {
      return await this.prisma.$transaction(async (tx) => {
        await this.lockForAudit(tx, user, id);
        const before = await tx.contact.findFirstOrThrow({
          where: { id, ...this.scopeWhere(user) },
          select: {
            isPrimary: true,
            isBillingContact: true,
            isDocumentsContact: true,
          },
        });
        // Archiving clears the roles in the same write (CHECK constraint).
        // Unarchiving never restores them.
        const result = await tx.contact.updateMany({
          where: {
            id,
            ...this.scopeWhere(user),
            archivedAt: archive ? null : { not: null },
          },
          data: archive
            ? {
                archivedAt: new Date(),
                isPrimary: false,
                isBillingContact: false,
                isDocumentsContact: false,
              }
            : { archivedAt: null },
        });
        if (result.count === 0) {
          const exists = await tx.contact.findFirst({
            where: { id, ...this.scopeWhere(user) },
            select: { id: true },
          });
          if (!exists) throw new NotFoundException(MSG_NOT_FOUND);
          throw new ConflictException(
            archive ? MSG_ALREADY_ARCHIVED : MSG_NOT_ARCHIVED,
          );
        }
        const roleChange = archive
          ? diffFields(ROLE_FIELDS, before, {
              isPrimary: false,
              isBillingContact: false,
              isDocumentsContact: false,
            })
          : null;
        await this.audit.record(tx, user, [
          {
            action: archive ? 'contact.archived' : 'contact.unarchived',
            entityId: id,
            ...roleChange,
          },
        ]);
        this.logger.log(
          `[contacts:${method}] actor=${user.id} contact=${id} changes=archivedAt${archive ? ',roles' : ''}`,
        );
        return this.loadDetail(tx, user, id);
      }, DEFAULT_TX_OPTIONS);
    } catch (error) {
      throw this.fail(method, error, MSG_SAVE_FAILED);
    }
  }

  /**
   * Makes room for a new primary. Runs under the account lock, in the same
   * transaction as the write that follows. Returns the demoted contact id, or
   * null when the company had no primary. The partial unique index is the
   * backstop if two requests still collide.
   */
  private async replacePrimary(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    accountId: string,
    selfId: string | null,
  ): Promise<string | null> {
    const currentWhere: Prisma.ContactWhereInput = {
      companyId: user.companyId,
      accountId,
      isPrimary: true,
      ...(selfId === null ? {} : { id: { not: selfId } }),
    };
    const current = await tx.contact.findFirst({
      where: currentWhere,
      select: { id: true, ownerId: true },
    });
    if (!current) return null;
    // One message for "not allowed" and "not visible": it names nobody.
    if (
      !hasPermission(user, MODULE, 'edit') ||
      !isInScope(user, MODULE, current.ownerId)
    ) {
      throw new ConflictException(MSG_PRIMARY_LOCKED);
    }
    const demoted = await tx.contact.updateMany({
      where: {
        id: current.id,
        ...this.scopeWhere(user),
        archivedAt: null,
        isPrimary: true,
      },
      data: { isPrimary: false, updatedAt: new Date() },
    });
    if (demoted.count === 0) {
      // Changed in the meantime (for example archived). Fine if none is left.
      const still = await tx.contact.findFirst({
        where: currentWhere,
        select: { id: true },
      });
      if (still) throw new ConflictException(MSG_PRIMARY_RACE);
      return null;
    }
    await this.audit.record(tx, user, [
      {
        action: 'contact.updated',
        entityId: current.id,
        before: { isPrimary: true },
        after: { isPrimary: false },
      },
    ]);
    return current.id;
  }

  private scopeWhere(user: AuthUser): Prisma.ContactWhereInput {
    return {
      companyId: user.companyId,
      ...ownerScope(user, MODULE, 'ownerId'),
    };
  }

  private canSeeAccounts(user: AuthUser): boolean {
    return hasPermission(user, ACCOUNTS_MODULE, 'view');
  }

  private visibleAccountWhere(user: AuthUser): Prisma.AccountWhereInput {
    return {
      companyId: user.companyId,
      ...ownerScope(user, ACCOUNTS_MODULE, 'ownerId'),
    };
  }

  /** Phone-like text matches the stored phone; otherwise every word must match. */
  private searchClauses(
    user: AuthUser,
    search: string,
  ): Prisma.ContactWhereInput[] {
    const digits = phoneSearchDigits(search);
    if (digits !== null) return [{ normalizedPhone: { contains: digits } }];
    const words = search
      .split(/\s+/)
      .filter((word) => word !== '')
      .slice(0, CONTACT_SEARCH_MAX_WORDS);
    return words.map((word) => {
      const or: Prisma.ContactWhereInput[] = [
        { firstName: { contains: word, mode: 'insensitive' } },
        { lastName: { contains: word, mode: 'insensitive' } },
        { email: { contains: word, mode: 'insensitive' } },
      ];
      // Company names only match companies the user can see.
      if (this.canSeeAccounts(user)) {
        or.push({
          account: {
            is: {
              ...this.visibleAccountWhere(user),
              name: { contains: word, mode: 'insensitive' },
            },
          },
        });
      }
      return { OR: or };
    });
  }

  /** Null for no phone; E.164 for a valid one; throws 400 otherwise. */
  private resolvePhone(input: string | null | undefined): string | null {
    if (input == null) return null;
    const result = normalizePhone(input);
    if (!result.valid) throw fieldError('phone', MSG_BAD_PHONE);
    return result.e164;
  }

  private providedFields(dto: CreateContactDto): string[] {
    return Object.entries(dto)
      .filter(([, value]) => value !== undefined && value !== null)
      .map(([key]) => key);
  }

  private async loadDetail(
    db: ContactDb,
    user: AuthUser,
    id: string,
  ): Promise<ContactDetail> {
    const record = await db.contact.findFirst({
      where: { id, ...this.scopeWhere(user) },
      include: DETAIL_INCLUDE,
    });
    if (!record) throw new NotFoundException(MSG_NOT_FOUND);
    return this.toDetail(user, record);
  }

  /** A company is visible with ACCOUNTS.view and an owner inside ACCOUNTS scope. */
  private resolveAccount(
    user: AuthUser,
    account: AccountRow | null,
  ): { account: AccountRef | null; hidden: boolean } {
    if (account === null) return { account: null, hidden: false };
    const visible =
      this.canSeeAccounts(user) &&
      isInScope(user, ACCOUNTS_MODULE, account.ownerId);
    if (!visible) return { account: null, hidden: true };
    return {
      account: {
        id: account.id,
        name: account.name,
        status: account.status,
        archived: account.archivedAt !== null,
      },
      hidden: false,
    };
  }

  private toSummary(user: AuthUser, record: ListRecord): ContactSummary {
    const archived = record.archivedAt !== null;
    const canDelete = hasPermission(user, MODULE, 'delete');
    const resolved = this.resolveAccount(user, record.account);
    return {
      id: record.id,
      firstName: record.firstName,
      lastName: record.lastName,
      name: fullName(record.firstName, record.lastName),
      jobTitle: record.jobTitle,
      email: record.email,
      phone: record.phone,
      account: resolved.account,
      accountHidden: resolved.hidden,
      isPrimary: record.isPrimary,
      isBillingContact: record.isBillingContact,
      isDocumentsContact: record.isDocumentsContact,
      owner: record.owner,
      tags: record.tags.map((row) => toTagRef(row.tag)),
      archivedAt: record.archivedAt?.toISOString() ?? null,
      createdAt: record.createdAt.toISOString(),
      updatedAt: record.updatedAt.toISOString(),
      actions: {
        edit: hasPermission(user, MODULE, 'edit') && !archived,
        reassign:
          hasPermission(user, MODULE, 'assign') &&
          (scopeUserIds(user, MODULE)?.length ?? 2) > 1,
        archive: canDelete && !archived,
        unarchive: canDelete && archived,
      },
    };
  }

  private toDetail(user: AuthUser, record: DetailRecord): ContactDetail {
    return { ...this.toSummary(user, record), createdBy: record.createdBy };
  }

  private fail(
    method: string,
    error: unknown,
    fallbackMessage: string,
  ): HttpException {
    if (error instanceof HttpException) return error;
    if (hasCode(error, 'P2002')) {
      const targets = p2002Targets(error);
      if (targets.some((t) => t.includes(EMAIL_INDEX_PART))) {
        return new ConflictException(MSG_EMAIL_TAKEN);
      }
      if (targets.some((t) => t === PRIMARY_INDEX || t === 'accountId')) {
        return new ConflictException(MSG_PRIMARY_RACE);
      }
      this.logger.warn(
        `[contacts:${method}] unique conflict on ${targets.join(',') || 'unknown'}`,
      );
      return new ConflictException(fallbackMessage);
    }
    if (isDeadlock(error)) return new ConflictException(MSG_CHANGED);
    this.logger.error(`[contacts:${method}] ${describeError(error)}`);
    return new InternalServerErrorException(fallbackMessage);
  }
}
