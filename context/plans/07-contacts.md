# 07 Contacts

Build-plan item: Phase 2, feature 07. Model + `contacts` module + `/contacts` list/detail; link to account, normalized email/phone, duplicate warning.

**Status of this contract:** final. The developer accepted all recommended answers on 2026-12-15 (section 9), so sections 3 to 6 apply as written.

**Built against the shipped 06 code, not plan 06.** Reference files: `server/src/accounts/**`, `client/src/components/accounts/{AccountsManagement,AccountFilters,AccountTable,AccountFormSheet,AccountDetailView}.tsx`.

**Reused as is:** `ownerScope` / `scopeUserIds` / `hasPermission`, `describeError`, `lockCompany`, `normalizePhone`, `TagsService.resolveByNames`, `EmptyBodyDto`, `Paginated<T>`, `GET /users/owner-options`, `GET /tags/options`, `GET /accounts/options`; `ListPageLayout`, `ListToolbar`, `FilterPanel`, `FilterSelect`, `ActiveFilterChips`, `ColumnsMenu`, `ListPagination`, `BackButton`, `useListReturnUrl`, `useUrlQuery`, `useColumnVisibility`, `useExitableDialog`, `useDebouncedValue`, `PhoneInput`, `TagPicker`, `AccountSelect`, `applyApiError`.

---

## 1. Goal

A user with `CONTACTS.view` sees **Contacts** in the sidebar and opens `/contacts`: a dense, full-bleed list of the people in their scope, with search, filters, columns, sorting and an archived view, behaving like the Companies list. Users with `CONTACTS.create` add a person in the wide side sheet, optionally link them to a company, and mark them as the primary contact and/or a billing contact. While typing, the form warns about people with the same email or phone, or the same name at the same company. An email already in use is rejected. `/contacts/[id]` shows the person; `/companies/[id]` gains a **Contacts** tab with its people and an Add contact button. Choosing a new primary contact replaces the old one, and a company can never end up with two. Dev seed adds sample contacts.

## 2. Scope

**In:** `Contact` model, `EntityTag.contactId` and the extended link CHECK; `contacts` module (list, duplicates, detail, create, edit, archive, unarchive); one exported method on `AccountsService` for linking; small shared extractions (5.9, 6.5); dev seed contacts; `contactsApi`, `/contacts`, `/contacts/[id]`, the Contacts tab on the company page; nav and page title.

**Out:** changing a contact's owner, `OwnerSelect`, bulk actions, AuditLog rows (08); leads and conversion (10, 11); deals and `primaryContactId` (13); timeline, tasks, files tabs (14 to 16); reminder sending (17, 23); the onboarding billing contact picker (21); contacts on `/clients` (21); CSV import/export, global search (27); `GET /contacts/options` (added by the first feature that needs a contact picker); second emails or phones, notes, postal address; a contact belonging to several companies (Q1).

## 3. Prisma changes

Two migrations, same split as 01 and 06: `add_contacts` (Prisma-generated), then `add_contacts_constraints` (raw SQL only).

```prisma
model Contact {
  id               String    @id @default(uuid()) @db.Uuid
  companyId        String    @db.Uuid
  ownerId          String    @db.Uuid
  createdById      String    @db.Uuid
  // The outside company this person works for.
  accountId        String?   @db.Uuid
  firstName        String
  lastName         String?
  jobTitle         String?
  // As entered, trimmed.
  email            String?
  // Lowercase of email.
  normalizedEmail  String?
  // E.164, same value as normalizedPhone for contacts.
  phone            String?
  normalizedPhone  String?
  isPrimary        Boolean   @default(false)
  isBillingContact Boolean   @default(false)
  archivedAt       DateTime? @db.Timestamptz(3)
  createdAt        DateTime  @default(now()) @db.Timestamptz(3)
  updatedAt        DateTime  @updatedAt @db.Timestamptz(3)

  company   Company     @relation(fields: [companyId], references: [id], onDelete: Restrict)
  owner     User        @relation("ContactOwner", fields: [ownerId], references: [id], onDelete: Restrict)
  createdBy User        @relation("ContactCreator", fields: [createdById], references: [id], onDelete: Restrict)
  account   Account?    @relation(fields: [accountId], references: [id], onDelete: Restrict)
  tags      EntityTag[]

  // Postgres treats NULLs as distinct, so no partial index is needed.
  @@unique([companyId, normalizedEmail])
  @@index([companyId, ownerId])
  @@index([companyId, archivedAt])
  @@index([companyId, normalizedPhone])
  @@index([companyId, firstName, lastName])
  @@index([accountId])
}
```

- `EntityTag`: add `contactId String? @db.Uuid`, relation `contact Contact? (onDelete: Cascade)`, `@@unique([tagId, contactId])`, `@@index([contactId])`. Update the "Features 07, 10 and 13 add..." comment.
- Back-relations: `Company.contacts`, `Account.contacts`, `User.ownedContacts` / `createdContacts`.
- `normalizedPhone` is kept although it equals `phone` here: db-schema.md lists it, and `Lead` needs both (a Meta lead can arrive with an unusable phone), so 10/11 match on the same column name in both tables.
- No enum changes. `PermissionModule.CONTACTS` and its role rows already exist.

**Raw SQL, `add_contacts_constraints`:**

```sql
-- One primary contact per account. Archived contacts never hold a role (CHECK below).
CREATE UNIQUE INDEX "Contact_one_primary_per_account"
  ON "Contact" ("accountId") WHERE "isPrimary" = true;

ALTER TABLE "Contact" ADD CONSTRAINT "Contact_first_name_not_blank_check"
  CHECK (btrim("firstName") <> '');
ALTER TABLE "Contact" ADD CONSTRAINT "Contact_last_name_not_blank_check"
  CHECK ("lastName" IS NULL OR btrim("lastName") <> '');
ALTER TABLE "Contact" ADD CONSTRAINT "Contact_normalized_email_check"
  CHECK (("email" IS NULL) = ("normalizedEmail" IS NULL)
    AND ("normalizedEmail" IS NULL OR "normalizedEmail" = lower(btrim("normalizedEmail"))));
ALTER TABLE "Contact" ADD CONSTRAINT "Contact_normalized_phone_check"
  CHECK (("phone" IS NULL) = ("normalizedPhone" IS NULL)
    AND ("normalizedPhone" IS NULL OR "normalizedPhone" ~ '^\+[1-9][0-9]{6,14}$'));
ALTER TABLE "Contact" ADD CONSTRAINT "Contact_roles_need_account_check"
  CHECK ("accountId" IS NOT NULL OR (NOT "isPrimary" AND NOT "isBillingContact"));
ALTER TABLE "Contact" ADD CONSTRAINT "Contact_archived_has_no_roles_check"
  CHECK ("archivedAt" IS NULL OR (NOT "isPrimary" AND NOT "isBillingContact"));

-- One statement, so the table is never without the rule.
ALTER TABLE "EntityTag"
  DROP CONSTRAINT "EntityTag_exactly_one_link",
  ADD CONSTRAINT "EntityTag_exactly_one_link" CHECK (num_nonnulls("accountId", "contactId") = 1);
```

**Risk to existing data: low.**
- `Contact` is new and `EntityTag.contactId` is a nullable column, so no existing row changes and there is no backfill.
- Every existing `EntityTag` row already has `accountId` set (the 06 CHECK guarantees it) and gets `contactId = NULL`, so it passes the new CHECK. Re-adding it scans and briefly locks `EntityTag`, which is tiny.
- Between the two migrations the old CHECK still holds. It only rejects contact tags, which nothing writes yet. Deploy both together, before the new server code.
- Generate `add_contacts` with `--create-only` and read it. It must contain no `DROP` (Prisma does not model the 01 partial index or any CHECK). Stop if it does. Never use `migrate reset` or `db push`.
- Afterwards: `prisma migrate diff` is empty, and the company tag count is unchanged.

**Seed:** `prisma/seed/seed-dev-contacts.ts`, called after `seedDevAccounts`; skipped when `NODE_ENV === 'production'`; one transaction; creates only what is missing and never overwrites. About 12 contacts, owned and created by the seeded Super Admin:
- found by `normalizedEmail`, or by `firstName + lastName + accountId` when there is no email;
- emails only on the companies' `.example` domains, so later reminder features can never mail a real person; UAE-format sample phones that pass `normalizePhone`;
- covers: a company with a primary and two billing contacts; one person who is both; a company with no contacts; a contact with no company; a contact with no email; two people sharing one phone; one tagged `VAT`;
- resolves companies by the 06 lookup keys and skips a contact whose company is missing or archived. If a company already has a primary, the seeded person is created as non-primary.

## 4. API contract

Envelope `{ success, data }`. Ids are UUID v4 (`ParseUUIDPipe({ version: '4' })`). A contact in another tenant or outside CONTACTS scope returns **404**, never 403. Messages say "company" for an Account.

### 4.1 Types (`server/src/contacts/contacts.types.ts`, mirrored in `client/src/types/index.ts`)

```ts
type ContactSummary = {
  id: string;
  firstName: string; lastName: string | null;
  name: string;                  // "First Last", built on the server
  jobTitle: string | null;
  email: string | null; phone: string | null; // phone is E.164
  account: AccountRef | null;    // null when none OR not visible to the user
  accountHidden: boolean;        // linked to a company the user cannot see
  isPrimary: boolean; isBillingContact: boolean;
  owner: UserRef; tags: TagRef[];
  archivedAt: string | null; createdAt: string; updatedAt: string;
  actions: { edit: boolean; archive: boolean; unarchive: boolean };
};
type ContactDetail = ContactSummary & { createdBy: UserRef };

type ContactDuplicateReason = 'EMAIL' | 'PHONE' | 'NAME';
type ContactDuplicates = {
  matches: {                     // in scope only, max 5
    id: string; name: string; archived: boolean;
    account: AccountRef | null;  // same visibility rule as above
    owner: UserRef; reasons: ContactDuplicateReason[];
  }[];
  hiddenCount: number;           // out-of-scope matches: one total, no names and no reasons
};
```

A company is **visible** when the user has `ACCOUNTS.view` and its owner is in their ACCOUNTS scope. `actions`: `edit` = `CONTACTS.edit` and not archived; `archive` / `unarchive` = `CONTACTS.delete` and the matching state.

### 4.2 Constants (server, mirrored on the client)

`CONTACT_NAME_PART_MAX_LENGTH = 80`, `CONTACT_JOB_TITLE_MAX_LENGTH = 120`, `CONTACT_TAGS_MAX = 10`, `CONTACT_DUPLICATES_MAX = 5`.

### 4.3 Routes, `@Controller('contacts')` (static paths before `:id`)

| Method | Path | `@RequirePermission` | Body / query | `data` |
| --- | --- | --- | --- | --- |
| GET | `/contacts` | `CONTACTS, view` | `ListContactsDto` | `Paginated<ContactSummary>` |
| GET | `/contacts/duplicates` | `CONTACTS, view` | `CheckContactDuplicatesDto` | `ContactDuplicates` |
| GET | `/contacts/:id` | `CONTACTS, view` | none | `ContactDetail` |
| POST | `/contacts` | `CONTACTS, create` | `CreateContactDto` | `ContactDetail` (201) |
| PATCH | `/contacts/:id` | `CONTACTS, edit` | `UpdateContactDto` | `ContactDetail` |
| POST | `/contacts/:id/archive` | `CONTACTS, delete` | `EmptyBodyDto` | `ContactDetail` (200) |
| POST | `/contacts/:id/unarchive` | `CONTACTS, delete` | `EmptyBodyDto` | `ContactDetail` (200) |

The company page uses `GET /contacts?accountId=<id>&sort=role`. No new route under `/accounts`.

### 4.4 DTOs

**`ListContactsDto`**
- `page`, `limit`, `search`, `ownerId`, `tagId`, `archived`: exactly as in `ListAccountsDto` (limit default 25, max 100).
- `accountId?`: `@IsOptional @IsUUID('4')`
- `noAccount?`: `@IsOptional @Transform(toBool) @IsBoolean`. Contacts with no company at all; a hidden company does not count. Ignored when `accountId` is sent.
- `role?`: `@IsOptional @IsIn(['PRIMARY', 'BILLING'])`
- `sort`: `@IsIn(['name','-name','updatedAt','-updatedAt','createdAt','-createdAt','role'])`, default `name`. `name` = first then last name; `role` = primary first, then billing, then name. Ties by `id`. No sort by company, because the order would hint at hidden names.

**`CheckContactDuplicatesDto`** (all optional, `trimString @IsString`): `email` (max 254), `phone` (max 40), `firstName` / `lastName` (max 80), `accountId` (`@IsUUID('4')`), `excludeId` (`@IsUUID('4')`). Needs an email, a phone, or `firstName` + `accountId`, else 400. An unusable email or phone is ignored, not rejected.

**`CreateContactDto`**
- `firstName`: `collapseSpaces @IsString @IsNotEmpty @MaxLength(80)`
- `lastName?`: `@IsOptional`, spaces collapsed and empty to null, `@IsString @MaxLength(80)`
- `jobTitle?`: `@IsOptional emptyToNull @IsString @MaxLength(120)`
- `email?`: `@IsOptional emptyToNull @IsEmail({ allow_utf8_local_part: false }) @MaxLength(254)`, message "Enter a valid email address"
- `phone?`: `@IsOptional emptyToNull @IsString @MaxLength(40)`, then `normalizePhone` in the service
- `accountId?`: `@IsOptional @IsUUID('4')`
- `isPrimary?`, `isBillingContact?`: `@IsOptional @IsBoolean`, default false
- `tagNames?`: same rules as `CreateAccountDto`, max `CONTACT_TAGS_MAX`

`ownerId`, `companyId`, `normalized*` and `archivedAt` are absent, so `forbidNonWhitelisted` rejects them.

**`UpdateContactDto`**: same fields, all optional. `undefined` = unchanged, `null` = clear. `firstName`, `tagNames`, `isPrimary` and `isBillingContact` use `@ValidateIf(value !== undefined)`, so `null` is rejected. `tagNames` replaces the set.

### 4.5 Errors

| Case | Status | Message |
| --- | --- | --- |
| DTO validation | 400 | field errors |
| Duplicates without usable input fields | 400 | "Provide an email, a phone number, or a name and company" |
| Invalid phone | 400 | `phone`: "Enter a valid phone number" |
| New company missing, out of scope or archived, or user lacks `ACCOUNTS.view` | 400 | `accountId`: "Choose an active company you can see" (one message, so nothing leaks) |
| A role set to true with no company | 400 | `accountId`: "Choose a company first" |
| Missing capability | 403 | guard default |
| Not found, other tenant or out of scope | 404 | "Contact not found" |
| Email already used (archived and out-of-scope contacts included) | 409 | "Another contact already uses this email" (no name or id) |
| Primary requested, but the current primary is out of the user's scope, or the user lacks `CONTACTS.edit` | 409 | "This company already has a primary contact you can't change" |
| Primary unique index hit anyway | 409 | "The primary contact was just changed. Try again" |
| Edit an archived contact | 409 | "Unarchive this contact before editing it" |
| Contact moved to another company while being edited | 409 | "This contact was just changed by someone else. Reload and try again" |
| Archive twice / unarchive an active contact | 409 | "This contact is already archived" / "This contact is not archived" |
| Anything else | 500 | "Failed to save contact" / "Failed to load contacts", logged with `describeError` |

## 5. Service rules

**5.1 Scope.** Every contact read and write starts from `{ companyId: user.companyId, ...ownerScope(user, CONTACTS, 'ownerId') }`. Visibility follows the **contact's** owner, never the company's owner. Company data in a contact response goes through the ACCOUNTS visibility rule in 4.1. Two filters must not leak a hidden company: the `accountId` filter also requires the account to be visible (otherwise an empty list), and searching by company name matches visible accounts only.

**5.2 Owner on create** (Q2). `createdById = user.id`. With a company, `ownerId` = the company's owner when that person is active and inside the creator's CONTACTS scope; otherwise, and with no company, `ownerId = user.id`. The creator can therefore always open what they just created. Moving a contact to another company later does not change its owner, and no route in 07 changes `ownerId`.

**5.3 Email and phone.** `email` is stored as typed (trimmed), `normalizedEmail` = trim + lowercase; no Gmail dot or plus rules. `phone` and `normalizedPhone` both take the E.164 result of `normalizePhone` (default region AE). Email is unique per tenant, archived contacts included, so unarchiving never collides. Phone is never unique (shared office lines).

**5.4 Duplicates.** Warn on the same email, the same phone, or the same first + last name (case-insensitive) **at the same visible company**. A name alone is not checked across companies: common names would warn all the time. Only email blocks, and only on save. Archived matches are included and badged. Out-of-scope matches add to `hiddenCount` only. An `accountId` the user cannot see is dropped from the check. Set `reasons` by exact comparison in code, as 06 does.

**5.5 Company link and roles.** New exported method on `AccountsService`, so `contacts` never queries the Account table for rules:

```ts
/** Locks the accounts, then returns the target if the user may link to it; else 400 on accountId. */
lockForLink(tx, user, accountId: string, alsoLock?: string[]): Promise<{ id: string; ownerId: string; ownerActive: boolean }>
```

It runs `SELECT "id" FROM "Account" WHERE "companyId" = $1 AND "id" IN (...) ORDER BY "id" FOR NO KEY UPDATE`, then checks `ACCOUNTS.view`, scope and `archivedAt IS NULL`. That lock also conflicts with the archive update in 06, so nobody can be linked to a company at the moment it is archived.

- Call it when `accountId` changes to a new company, or when either role is sent as `true` (on the effective company). When moving, pass the old company in `alsoLock`; ordered locking prevents deadlocks.
- Changing company resets both roles to false unless the same request sends them. Clearing the company always resets them.
- Setting a role to false, or unlinking, needs no check on the company, so it works for a hidden or archived one.
- If the company is archived or hidden and neither the link nor a role is being added, the contact's other fields stay editable.

**5.6 One primary per company.** Under the lock, in the same transaction: find the current primary of that company (other than this contact). If there is one, the user needs `CONTACTS.edit` and it must be in their CONTACTS scope, else 409. Demote it first (`updateMany` guarded by id, scope and `isPrimary: true`), then write this contact. The index is checked per row, so the order matters. Two simultaneous requests run one after the other and the last one wins; the partial unique index is the backstop. Any explicit `isPrimary: true` takes this path, even if the row already looks primary. Any number of billing contacts is allowed, and one person can be both.

**5.7 Writes.** Follow `AccountsService.update`: read in scope, build the changes, then a guarded `updateMany` (`id`, scope, `archivedAt: null`, and `accountId` equal to the value read). On count 0, re-read to choose 404, "archived" 409 or "changed by someone else" 409. Order inside the transaction: account locks, demote, contact row, tags. Create, update, archive and unarchive each run in one `$transaction`. Put the body of `create` in a method that takes `tx`, so 11 can call it.

**5.8 Archive.**
- **Contact:** sets `archivedAt` and clears both roles in the same write (enforced by the CHECK). Unarchive does not restore roles. Archived contacts are read-only and left out of lists.
- **Company archived** (Q3): its contacts are untouched. They stay listed and linked, with the company badged "Archived", and keep their roles. No contact can be added to an archived company. Unarchiving it needs no repair.

**5.9 Shared changes on the server** (no behaviour change for Companies):
- `common/db-helpers.ts` `p2002Targets`: with the Prisma 7 pg adapter, `meta.target` is not filled in; the index name is in `meta.driverAdapterError.cause.constraint` (`{ index }` or `{ fields }`). Read that too. Contacts needs it to tell the email conflict from the primary conflict (`Contact_companyId_normalizedEmail_key` / `Contact_one_primary_per_account`). Check that the `accounts`, `users` and `teams` callers still match on substrings. An unknown target falls back to "Failed to save contact", never to a guess.
- Move `emptyToNull`, `collapseEach` and `tagIdentity` from `accounts/dto/account-transforms.ts` to `common/transforms.ts`, and `fieldError` from `accounts.service.ts` to `common/errors/field-error.ts`.

**5.10 Search** (max 120 characters). If the text looks like a phone (only digits, spaces, `+ - ( ) .`, with at least 3 digits), strip to digits, drop a leading `00` or `0`, and match `normalizedPhone` contains. Otherwise split on spaces (first 5 words); every word must match first name, last name, email or a visible company's name. So "Sara Khan" works across the two name columns. Put the phone part in `common/normalize/phone-search.ts`.

**5.11 Invariants that apply (architecture.md):**
- "Controllers contain no Prisma calls and no business logic."
- "Every service method that touches owned records takes the current user and applies company + permission scope — never return unscoped data and rely on the frontend to filter."
- "`PrismaService` is the only way modules touch the database."
- "Every `POST`/`PATCH`/`DELETE` has a `class-validator` DTO."
- "A record has exactly one owner; ownership changes go through the reassign flow and write `AuditLog`."
- "Duplicate detection normalizes email (lowercase/trim), phone (E.164-style digits) and domain (lowercase, no `www.`) before comparison; uniqueness on normalized values is enforced per company where the model declares it."
- "Records are archived (`archivedAt`) rather than hard-deleted unless the entity explicitly allows deletion; archived records are excluded from lists and reports by default."
- "Reminders to clients go only to contacts flagged as billing/primary contacts and use approved templates."
- "Modules communicate through domain events or provider interfaces; no module imports another module's repository or reaches into its tables."

**Events:** none. **AuditLog:** none until 08. Log one line per mutation: `[contacts:<method>] actor=<id> contact=<id> changes=<field names>`, plus `demoted=<id>` when a primary is replaced. Never log names, emails or phones.

## 6. Frontend contract

Paths are `client/src/...`. No shadcn component needs installing: the roles use the installed `Checkbox`.

### 6.1 RTK Query: `store/api/contactsApi.ts`

| Endpoint | Tags |
| --- | --- |
| `listContacts` | provides `{Contact, LIST}` and `{Contact, id}` per row |
| `getContact` | provides `{Contact, id}`, `{Contact, RELATIONS}` |
| `checkContactDuplicates` | provides `{Contact, DUPLICATES}` |
| `createContact` | invalidates `LIST`, `DUPLICATES`, `RELATIONS`, `{Tag, OPTIONS}` |
| `updateContact` | the same plus `{Contact, id}` |
| `archiveContact` / `unarchiveContact` | invalidates `{Contact, id}`, `LIST`, `DUPLICATES`, `RELATIONS` |

`RELATIONS` refreshes other open contacts when a primary is replaced. In `accountsApi.ts`, `updateAccount`, `archiveAccount` and `unarchiveAccount` also invalidate `{Contact, LIST}` and `{Contact, RELATIONS}`, because contact rows show the company's name and archived state. `Contact` is already in `TAG_TYPES`.

### 6.2 Routes and navigation

- `app/(protected)/contacts/page.tsx` and `contacts/[id]/page.tsx`: same shape as the companies pages (`PermissionGate` `CONTACTS.view`, `AccessDenied`, `Suspense` on the list).
- `NAV_ITEMS`: "Contacts", `/contacts`, after Companies, `ContactBookIcon`, tone `teal` (unused), not `mobilePrimary`, so it sits in the mobile Menu. `PAGE_META`: "Contacts".

### 6.3 Components (`components/contacts/`)

- **`ContactsManagement`**: follows `AccountsManagement`, including URL state, past-the-end paging, `useExitableDialog` and closing dialogs in an effect cleanup. Search placeholder "Search name, email, phone or company". Columns key `vista.contacts.columns`.
- **`ContactFilters`**: Company (server search through `listAccountOptions`, with "All companies" and "No company"; hidden without `ACCOUNTS.view`), Role (All / Primary / Billing), Owner (hidden for OWN scope; `module: "CONTACTS"`), Tag, Records. Chips for each. URL keys `company` (`none` or a UUID), `role`, `owner`, `tag`, `view`, `q`, `sort`, `page`, `size`.
- **`ContactTable`**: columns Name (link, sortable), Company (link; "Archived" badge; muted "Outside your scope" when hidden; "Not set"), Job title, Email, Phone (`dir="ltr" tabular-nums`), Roles, Owner, Tags, Updated (sortable), Actions.
- **`ContactRoleBadges`**: "Primary" (`secondary`) and "Billing" (`outline`), always with text.
- **`ContactFormSheet`**: follows `AccountFormSheet` (fresh data on edit, `base` snapshot, changed fields only, phone checked lazily). Props add `defaultAccount?: AccountOption` and `onCreated?`.
  - Main fields: First name (required), Last name, Email, Phone, Company (`AccountSelect`), Job title, then the checkboxes "Primary contact" and "Billing contact". "More details": Tags.
  - The checkboxes are disabled with the hint "Choose a company first" when there is no company. If the company is hidden, they can only be unticked. Without `ACCOUNTS.view` the company field and checkboxes are not shown.
  - Ticking Primary when the company has a visible primary shows "Replaces <name> as the primary contact" (from `listContacts({ accountId, role: "PRIMARY", limit: 1 })`).
  - Billing without an email shows "Without an email, this person won't get payment reminders." It does not block.
  - **Changing the company unticks both checkboxes, and a PATCH containing `accountId` always sends both flags explicitly.** The server resets roles on a move, so a changed-fields-only request would silently lose a re-ticked Primary.
  - A hidden company shows "This contact's company is outside your scope. Choosing one here replaces it." and is not sent unless a new one is picked.
  - 409 messages map to fields by text: "email" to `email`, "primary contact" to the Primary checkbox.
  - From `/contacts`, saving opens the new contact's page; from the company page it stays there with a toast.
- **`ArchiveContactDialog`** and **`hooks/useUnarchiveContact`**: as for accounts. Text: "They will be hidden from lists until someone unarchives them." When a role is held, add "They will also stop being the primary/billing contact for <company>."
- **`ContactDetailView`**: the Companies detail layout. Back to Contacts; header with name, job title, role badges, owner, archived notice and actions; Overview tab (email as `mailto:`, phone as `tel:`, job title); summary (company link or "Company outside your scope", owner, created by, tags).
- **`AccountContactsTab`** in `AccountDetailView`: a second tab, "Contacts", shown only with `CONTACTS.view`. Compact table sorted by `role` (Name, Job title, Email, Phone, Roles, Actions), no nested surface, 25 per page with `ListPagination` in local state. "Add contact" needs `CONTACTS.create` and is hidden for an archived company; it opens the sheet with the company filled in. The query runs only once the tab is opened.

### 6.4 States

List, filters and detail use the same skeleton, empty, error and not-found states as Companies ("No contacts yet." / "No contacts match these filters." / "Contact not found"). The company tab shows "No contacts for this company yet." with Add contact if permitted, and its own error with Retry.

### 6.5 Shared changes on the client (mechanical; Companies must look and behave the same)

- `DuplicateWarning`: accept neutral data `{ matches: { id, name, detail: string | null, archived, owner, reasons: string[] }[]; hiddenCount }`, with reason labels passed in by the caller. `AccountFormSheet` maps to it.
- Move the owner and tag filters out of `AccountFilters` into `components/common/OwnerFilterSelect.tsx` (takes `module`) and `TagFilterSelect.tsx`; `SortHead` and the header classes out of `AccountTable`; `Detail`, `DetailList` and `NotSet` out of `AccountDetailView`.
- Do not build the generic `DataTable` yet. 08 adds row selection and is the right time.

## 7. Tests

No automated feature tests (developer process). Write only cheap pure specs: `phone-search.spec.ts`, and `db-helpers.spec.ts` for `p2002Targets` with both error shapes. `npm test`, `tsc`, lint and build must pass on both apps.

**For the combined test pass** (docs-keeper adds these to `progress-tracker.md`):
1. Contacts scope for each built-in role: Sales own, Manager team, Admin / Super Admin / Service Staff company (Service Staff view only), and 404 outside scope.
2. A hidden company never leaks through list, detail, the `accountId` filter, search or duplicates.
3. Two parallel "make primary" requests leave exactly one primary. Replacing a hidden primary gives 409.
4. Linking while the company is being archived; moving a contact while it is being edited.
5. DB constraints: email uniqueness including archived, one primary, roles need a company, archived has no roles, and an `EntityTag` row with zero or two links is rejected.

**Manual test:**
1. Migrations apply, company tags are still there, and the seed runs twice without duplicates.
2. Create a contact with `050 123 4567` and a mixed-case email. The phone shows as `+971501234567`, and the same email in another case is rejected.
3. Type a phone another contact has: a warning shows and saving still works.
4. On a company, add A as primary, then B as primary: B replaces A, and the form says so first.
5. Move B to another company: the roles clear unless re-ticked. Re-tick Primary in the same edit and check it is kept.
6. Archive B: the roles are gone, and unarchiving does not bring them back.
7. Archive a company: its contacts stay listed, the company shows "Archived", and Add contact is gone.
8. As Sales, open another rep's contact by URL: "Contact not found". As Manager, add a contact to a rep's company: the rep can see it.
9. Check the list, form, detail and company tab in both themes and on mobile, and re-check the Companies list, form and detail after the shared changes.

## 8. Work split

1. The developer answers section 9. Update sections 3 to 6 if needed.
2. `db-schema`: model, two migrations, seed. Then generate the client.
3. In parallel, because sections 3 to 6 are complete: `backend-api` (5.9 first, then `AccountsService.lockForLink`, then the `contacts` module, plus the two specs) and `frontend-ui` (6.5 first, then `contactsApi`, pages and the company tab).
4. `test-writer`: not run.
5. Orchestrator checks, developer manual test, one `invariant-reviewer` pass (focus: 5.1, 5.5, 5.6), then `docs-keeper`.

**How later features build on this**
- **08 Reassign:** `CONTACTS.assign`, contacts are a second entity for `/records/reassign`. 08 must decide whether reassigning a company offers to move its contacts too; under Q2 they normally share an owner. Add audit rows for contact create, update, archive and primary replacement.
- **09 Tags:** merging tags must also move `contactId` links without breaking `@@unique([tagId, contactId])`.
- **10 Leads:** match on `normalizedEmail` / `normalizedPhone` by calling `ContactsService` duplicates, not the table. `EntityTag` gains `leadId`, so the CHECK is replaced again.
- **11 Conversion:** calls the transactional create inside its own transaction and normally makes the person primary when the account is new. It must handle an email held by an archived or out-of-scope contact, which the unique rule blocks.
- **13 Deals:** `primaryContactId` should belong to the deal's account. Add `GET /contacts/options` then.
- **21 / 23 Onboarding and reminders:** `billingContactIds` must be contacts of that account. Recipients are unarchived contacts with the role and an email. 21 should warn when a client has no billing contact with an email, and 23 should decide whether an archived company gets reminders.

## 9. Open questions

Each has a recommended default, and the plan above assumes it.

**Q1. Can one person be a contact for more than one company?**
For example, an owner with three companies who should get payment reminders for each.
*Recommended:* no, for now. One person belongs to one company, and an email address can be used by only one contact, as the docs say today.
*Why:* starting strict is easy to relax later, while cleaning up duplicates afterwards is hard. The catch is that such an owner could be the billing contact for only one of their companies. **If this is common among your clients, say so now**: we would let a person link to several companies, with separate primary and billing roles for each. That is more work, but best done before leads and billing are built on top.

**Q2. When someone adds a contact to a company, who owns the contact?**
Ownership decides who can see it.
*Recommended:* the owner of the company. If the contact has no company, the person adding it owns it.
*Why:* otherwise, when a manager adds a contact to a sales rep's company, the rep would not see that person on their own company.

**Q3. When a company is archived, what happens to its contacts?**
*Recommended:* they stay active and visible, with the company marked "Archived".
*Why:* people often still matter after a company is closed, and nothing needs restoring if the company is brought back. The alternative is to archive them along with the company.

### Resolved 2026-12-15 (developer accepted all recommendations)

- Q1: one person belongs to one company; an email is used by only one contact.
- Q2: the contact owner is the company owner; without a company, the creator.
- Q3: archiving a company leaves its contacts active; the company shows as Archived.
- Also approved: fix unique-conflict mapping for the Prisma 7 pg adapter in `common/db-helpers.ts`, and switch `roles.service.ts` (including its code-clash retry) to the shared helper.
- Tests follow the lean rule: cheap pure unit specs only now; DB, scope and race tests go to the combined test pass.

### Assumptions (settled here, no answer needed)

- Only the first name is required. Email, phone and company are optional.
- One primary contact per company; choosing a new one replaces the old one after a visible hint. Any number of billing contacts. The first contact is not made primary automatically.
- You cannot replace a primary contact you are not allowed to see. The message says one exists, without naming them.
- The same phone only warns. The same email blocks, even when the other contact is archived or belongs to someone else, and never says who has it.
- A contact is seen by whoever is in scope for the contact itself, not for its company. A company page shows only the contacts you can see.
- Archiving needs the Delete permission, as for Companies: Admin and Super Admin by default. No role permissions change.
- One email and one phone per contact.

### Conflicts between docs (resolved as shown)

| Conflict | Resolution |
| --- | --- |
| architecture.md calls the link an "optional primary `accountId`", hinting at secondary companies; db-schema.md has a single `accountId` | db-schema.md, pending Q1 |
| No doc limits a company to one `isPrimary` contact | One, enforced by a partial unique index; docs-keeper adds it to db-schema.md |
| library-docs.md says unique normalized email needs a raw-SQL partial index | Plain `@@unique`, as 06 did for domains, because NULLs do not collide |
| architecture.md says phones compare as "E.164-style digits"; 06 stores `+` and digits | E.164 with `+` |
| ui-rules.md wants Open / Link / Create anyway in duplicate warnings; 06 shipped Open plus normal save | Follow 06 |
| ui-rules.md says the owner filter defaults to the current user for reps; 06 hides it for Own scope | Follow 06 |
| code-standards.md shows `console.error` in services; the code uses Nest `Logger` with `describeError` | Follow the code |

No new package is needed.
