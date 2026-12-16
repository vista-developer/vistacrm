# 06 Accounts

Build-plan item: Phase 2, feature 06. Model + `accounts` module + `/accounts` list/detail; normalized domain uniqueness, duplicate warning, tags, archive.

**Status of this contract:** draft, waiting for developer answers in section 9. Recommended answers are written into sections 3 to 6. If the developer picks a different answer, update those sections before any agent starts.

**Reused, not rebuilt:** `PermissionGuard`, `@RequirePermission`, `@AuthenticatedOnly`, `@CurrentUser`, `ownerScope` / `scopeUserIds` / `isInScope`, `hasPermission`, `Paginated<T>`, `describeError`, `users/dto/transforms.ts` (`trimString`, `collapseSpaces`), the list layout from `UserTable` (filter row, skeleton, empty, error, `ListPagination`), `OptionSelect`, `useUrlQuery`, `useDebouncedValue`, `usePermission`, `PermissionGate`, `AccessDenied`, `ContentSurface`, `getPageMeta`, `isApiError`.

---

## 1. Goal

A signed-in user with `ACCOUNTS.view` sees **Accounts** in the sidebar (mobile: Menu drawer) and opens `/accounts`: a server-paged table of the outside companies in their scope (Sales: own; Manager: team; Admin and Super Admin: company), with search, status, owner, tag and industry filters, sort, and an archived view. Users with `ACCOUNTS.create` add an account in a side sheet. While typing, the form warns about existing accounts with the same name, domain or TRN. A domain already used by another account is rejected. Tags can be picked or created inline. `/accounts/[id]` shows the record header (name, status, owner, actions), an Overview tab and a summary panel (owner, tags, parent and child accounts). Users with `ACCOUNTS.edit` edit it; users with `ACCOUNTS.delete` archive and unarchive it. Dev seed adds sample accounts.

## 2. Scope

**In:** `Account`, `Tag`, `EntityTag` (account link only) models and migrations; `accounts` module (list, detail, create, edit, archive, unarchive, duplicate check, account options for the parent picker); a small `tags` module (tag options and the find-or-create helper); `GET /users/owner-options`; domain and name normalizers in `server/src/common/normalize/`; dev seed accounts; client `accountsApi`, `tagsApi`, owner-options endpoint, `/accounts` and `/accounts/[id]`, nav item and `PAGE_META` entries.

**Out:** owner reassignment and the `assign` mode of `OwnerSelect`, the audit log writer (08); contacts (07); tag settings page (rename, colour, merge, delete) (09); leads and conversion (10, 11); deals, timeline, tasks, files tabs (13 to 16); `/clients` view and any status change driven by billing (onboarding and billing features); CSV import and export; bulk actions; global search.

## 3. Prisma changes

Migrations (same pattern as 01): `add_accounts_and_tags` (Prisma-generated) then `add_accounts_and_tags_constraints` (raw SQL only).

```prisma
enum AccountStatus { PROSPECT ACTIVE PAUSED CHURNED }

model Account {
  id                 String        @id @default(uuid()) @db.Uuid
  companyId          String        @db.Uuid
  ownerId            String        @db.Uuid
  createdById        String        @db.Uuid
  parentAccountId    String?       @db.Uuid
  name               String
  normalizedName     String        // see 5. Normalization
  website            String?       // as entered, trimmed
  normalizedDomain   String?
  status             AccountStatus @default(PROSPECT)
  trn                String?       // 15 digits, separators stripped
  tradeLicenseNumber String?
  industry           String?       // value from ACCOUNT_INDUSTRIES
  size               String?       // value from ACCOUNT_SIZES
  phone              String?       // raw display text, not normalized (Q11)
  addressLine1       String?
  addressLine2       String?
  city               String?
  region             String?       // emirate / state
  postalCode         String?
  country            String?       @db.Char(2) // ISO 3166-1 alpha-2
  archivedAt         DateTime?     @db.Timestamptz(3)
  createdAt          DateTime      @default(now()) @db.Timestamptz(3)
  updatedAt          DateTime      @updatedAt @db.Timestamptz(3)

  company   Company     @relation(fields: [companyId], references: [id], onDelete: Restrict)
  owner     User        @relation("AccountOwner", fields: [ownerId], references: [id], onDelete: Restrict)
  createdBy User        @relation("AccountCreator", fields: [createdById], references: [id], onDelete: Restrict)
  parent    Account?    @relation("AccountParent", fields: [parentAccountId], references: [id], onDelete: Restrict)
  children  Account[]   @relation("AccountParent")
  tags      EntityTag[]

  @@unique([companyId, normalizedDomain]) // Postgres treats NULLs as distinct, so no partial index is needed
  @@index([companyId, ownerId])
  @@index([companyId, archivedAt])
  @@index([companyId, normalizedName])
  @@index([companyId, trn])
  @@index([companyId, status])
  @@index([parentAccountId])
}

model Tag {
  id             String   @id @default(uuid()) @db.Uuid
  companyId      String   @db.Uuid
  name           String   // display, trimmed, spaces collapsed
  normalizedName String   // lowercase of name
  color          String?  // null in 06; palette set in 09
  createdById    String?  @db.Uuid
  createdAt      DateTime @default(now()) @db.Timestamptz(3)
  updatedAt      DateTime @updatedAt @db.Timestamptz(3)

  company   Company     @relation(fields: [companyId], references: [id], onDelete: Restrict)
  createdBy User?       @relation("TagCreator", fields: [createdById], references: [id], onDelete: SetNull)
  entities  EntityTag[]

  @@unique([companyId, normalizedName])
}

model EntityTag {
  id        String   @id @default(uuid()) @db.Uuid
  companyId String   @db.Uuid
  tagId     String   @db.Uuid
  accountId String?  @db.Uuid // 07/10/13 add contactId, leadId, dealId
  createdAt DateTime @default(now()) @db.Timestamptz(3)

  company Company  @relation(fields: [companyId], references: [id], onDelete: Restrict)
  tag     Tag      @relation(fields: [tagId], references: [id], onDelete: Cascade)
  account Account? @relation(fields: [accountId], references: [id], onDelete: Cascade)

  @@unique([tagId, accountId])
  @@index([accountId])
  @@index([companyId])
}
```

Add back-relations on `Company` (`accounts`, `tags`, `entityTags`) and `User` (`ownedAccounts`, `createdAccounts`, `createdTags`).

**Raw SQL (`add_accounts_and_tags_constraints`):**
- `Account`: `CHECK ("parentAccountId" IS NULL OR "parentAccountId" <> id)`; `CHECK (trn IS NULL OR trn ~ '^[0-9]{15}$')`; `CHECK ("normalizedDomain" IS NULL OR ("normalizedDomain" = lower("normalizedDomain") AND "normalizedDomain" NOT LIKE 'www.%'))`; `CHECK (country IS NULL OR country ~ '^[A-Z]{2}$')`; `CHECK (btrim(name) <> '')`.
- `Tag`: `CHECK ("normalizedName" = lower("normalizedName"))`; `CHECK (btrim(name) <> '')`.
- `EntityTag`: `CHECK (num_nonnulls("accountId") = 1)`, named `EntityTag_exactly_one_link`. Later features drop and recreate it with the new FK columns.
- Verify with an empty `prisma migrate diff` afterwards (library-docs, Prisma).

**Seed** (Q17): a `seedDevAccounts` step in `prisma/seed/`, skipped when `NODE_ENV === 'production'`. About 8 accounts owned and created by the seeded Super Admin, all `PROSPECT`, a mix of industries and UAE cities, one parent with one child, two tags (`VAT`, `Corporate Tax`). Idempotent: look up by `(companyId, normalizedDomain)`, or `normalizedName` when there is no domain.

## 4. API contract

Envelope `{ success, data }`. All ids are UUID v4 (`ParseUUIDPipe({ version: '4' })`). Ids that are in another company or outside the user's ACCOUNTS scope return **404** "Account not found" (never 403, so existence does not leak). String fields use `trimString`, then an empty string becomes `null`.

### 4.1 Shared types (`server/src/accounts/accounts.types.ts`, mirrored in `client/src/types`)

```ts
type AccountStatus = 'PROSPECT' | 'ACTIVE' | 'PAUSED' | 'CHURNED';
type UserRef = { id: string; name: string; isActive: boolean };
type TagRef = { id: string; name: string; color: string | null };
type AccountRef = { id: string; name: string; status: AccountStatus; archived: boolean };

type AccountSummary = {
  id: string; name: string; website: string | null; domain: string | null;
  status: AccountStatus; industry: string | null; size: string | null;
  city: string | null; country: string | null;
  owner: UserRef; tags: TagRef[];
  archivedAt: string | null; createdAt: string; updatedAt: string;
  actions: { edit: boolean; archive: boolean; unarchive: boolean };
};

type AccountDetail = AccountSummary & {
  trn: string | null; tradeLicenseNumber: string | null; phone: string | null;
  addressLine1: string | null; addressLine2: string | null; region: string | null; postalCode: string | null;
  createdBy: UserRef;
  parent: AccountRef | null;   // null when no parent OR parent is out of scope
  parentHidden: boolean;       // true when a parent exists but is out of scope
  children: AccountRef[];      // in-scope, non-archived children only, max 50
};

type DuplicateReason = 'NAME' | 'DOMAIN' | 'TRN';
type AccountDuplicates = {
  matches: (AccountRef & { domain: string | null; owner: UserRef; reasons: DuplicateReason[] })[]; // in scope, max 5
  hiddenCount: number; // matches outside the user's scope: count only, no names (Q4)
};
type AccountOption = { id: string; name: string; domain: string | null };
type OwnerOption = { id: string; name: string; isActive: boolean };
type TagOption = TagRef;
```

`actions` flags: `edit` = `ACCOUNTS.edit` and not archived; `archive` = `ACCOUNTS.delete` and not archived; `unarchive` = `ACCOUNTS.delete` and archived. Scope is already implied, because out-of-scope rows are never returned.

### 4.2 Constants (`server/src/common/constants.ts`, mirrored in `client/src/lib/constants.ts`)

`ACCOUNT_NAME_MAX_LENGTH = 200`, `ACCOUNT_TAGS_MAX = 10`, `TAG_NAME_MAX_LENGTH = 40`, `ACCOUNT_PARENT_MAX_DEPTH = 10`, `ACCOUNT_INDUSTRIES` (Q9: `TRADING`, `REAL_ESTATE`, `CONSTRUCTION`, `HOSPITALITY`, `RETAIL`, `HEALTHCARE`, `EDUCATION`, `TECHNOLOGY`, `MANUFACTURING`, `LOGISTICS`, `PROFESSIONAL_SERVICES`, `FINANCIAL_SERVICES`, `MEDIA`, `NON_PROFIT`, `OTHER`, with labels on the client), `ACCOUNT_SIZES` (`1-10`, `11-50`, `51-200`, `201-500`, `500+`), `FREE_MAIL_DOMAINS` (gmail.com, googlemail.com, yahoo.com, ymail.com, hotmail.com, outlook.com, live.com, msn.com, icloud.com, me.com, aol.com, proton.me, protonmail.com, gmx.com, mail.com, yandex.com), `LEGAL_SUFFIXES` (llc, l l c, fze, fzco, fz llc, fzllc, dmcc, ltd, limited, co, company, est, establishment, plc, inc, llp, sole proprietorship llc).

### 4.3 Routes, `@Controller('accounts')` (static paths are declared before `:id`)

| Method | Path | Permission | Body / query | `data` |
| --- | --- | --- | --- | --- |
| GET | `/accounts` | `ACCOUNTS, view` | `ListAccountsDto` | `Paginated<AccountSummary>` |
| GET | `/accounts/duplicates` | `ACCOUNTS, view` | `CheckAccountDuplicatesDto` | `AccountDuplicates` |
| GET | `/accounts/options` | `ACCOUNTS, view` | `AccountOptionsDto` | `Paginated<AccountOption>` (page 1) |
| GET | `/accounts/:id` | `ACCOUNTS, view` | none | `AccountDetail` |
| POST | `/accounts` | `ACCOUNTS, create` | `CreateAccountDto` | `AccountDetail` (201) |
| PATCH | `/accounts/:id` | `ACCOUNTS, edit` | `UpdateAccountDto` | `AccountDetail` |
| POST | `/accounts/:id/archive` | `ACCOUNTS, delete` | `EmptyBodyDto` | `AccountDetail` |
| POST | `/accounts/:id/unarchive` | `ACCOUNTS, delete` | `EmptyBodyDto` | `AccountDetail` |

**Other modules:**

| Method | Path | Permission | Query | `data` |
| --- | --- | --- | --- | --- |
| GET | `/tags/options` | `@AuthenticatedOnly()` | `TagOptionsDto` | `Paginated<TagOption>` (page 1) |
| GET | `/users/owner-options` | `@AuthenticatedOnly()`; the service requires `hasPermission(user, module, 'view')`, else 403 | `OwnerOptionsDto` | `Paginated<OwnerOption>` (page 1) |

`owner-options` returns users whose id is in `scopeUserIds(user, module)` (null means all company users), active and inactive, active first, then by name. It exists so the owner filter works for roles without `USERS.view` (Q14).

### 4.4 DTOs

**`ListAccountsDto`**: `page` (`@Type(() => Number) @IsInt @Min(1)`, default 1); `limit` (`@IsInt @Min(1) @Max(100)`, default 25); `search?` (`trimString @IsString @MaxLength(120)`, matches name or normalizedDomain `contains` case-insensitive, or `trn` prefix when the search is digits only); `status?` (`@IsEnum(AccountStatus)`); `ownerId?` (`@IsUUID('4')`; an owner outside scope returns an empty list, not an error); `tagId?` (`@IsUUID('4')`); `industry?` (`@IsIn(ACCOUNT_INDUSTRIES)`); `archived?` (`toBool @IsBoolean`, default false; true returns only archived rows); `sort` (`@IsIn(['name','-name','updatedAt','-updatedAt','createdAt','-createdAt'])`, default `name`; ties broken by `id`).

**`CheckAccountDuplicatesDto`**: `name?` (`@IsString @MaxLength(200)`), `website?` (`@IsString @MaxLength(255)`), `trn?` (`@IsString @MaxLength(30)`), `excludeId?` (`@IsUUID('4')`). At least one of name, website or trn is required, else 400. An invalid website or TRN is ignored here (no 400), because the form validates them itself. Matches include archived accounts (`archived: true`).

**`AccountOptionsDto`**: `search?` (`trimString @IsString @MaxLength(120)`), `excludeId?` (`@IsUUID('4')`), `limit` (`@IsInt @Min(1) @Max(50)`, default 20). In scope and not archived only.

**`CreateAccountDto`**:
- `name`: `collapseSpaces @IsString @IsNotEmpty @MaxLength(200)`
- `website?`: `@IsString @MaxLength(255)`; must normalize to a valid domain (5), else 400 field error "Enter a valid website or domain"
- `trn?`: `@IsString`; spaces and dashes are removed, then `@Matches(/^\d{15}$/)` "TRN must be 15 digits" (Q10)
- `tradeLicenseNumber?`: `@IsString @MaxLength(50)`
- `industry?`: `@IsIn(ACCOUNT_INDUSTRIES)`; `size?`: `@IsIn(ACCOUNT_SIZES)`
- `phone?`: `@IsString @MaxLength(40) @Matches(/^[0-9+()\-\s.]+$/)`
- `addressLine1?`, `addressLine2?`: `@IsString @MaxLength(200)`; `city?`, `region?`: `@IsString @MaxLength(80)`; `postalCode?`: `@IsString @MaxLength(20)`
- `country?`: uppercased, `@IsISO31661Alpha2()`; default `AE` when any address field is given (Q12)
- `parentAccountId?`: `@IsUUID('4')`
- `tagNames?`: `@IsArray @ArrayMaxSize(10) @ArrayUnique` (case-insensitive after the transform), each `collapseSpaces @IsString @IsNotEmpty @MaxLength(40)`

No `ownerId` and no `status` (Q5, Q6, Q16). No `companyId`, ever.

**`UpdateAccountDto`**: the same fields, all optional. `undefined` means unchanged. `null` clears an optional field (`name` cannot be null). `tagNames`, when sent, replaces the whole tag set (`[]` clears it).

### 4.5 Error cases

| Case | Status | Message |
| --- | --- | --- |
| DTO validation | 400 | field errors |
| No query field on duplicates | 400 | "Provide a name, website or TRN" |
| Website does not normalize | 400 | field `website`: "Enter a valid website or domain" |
| Parent missing, out of scope or archived | 400 | field `parentAccountId`: "Choose a parent account you can see" |
| Parent is self or a descendant, or the chain is deeper than 10 | 400 | field `parentAccountId`: "This would create a loop of parent accounts" |
| No `ACCOUNTS` capability for the route | 403 | guard default |
| `owner-options` without `<module>.view` | 403 | "You don't have access to this list" |
| Id not found, in another company or out of scope | 404 | "Account not found" |
| Edit an archived account | 409 | "Unarchive this account before editing it" |
| Archive an archived account, or unarchive an active one | 409 | "This account is already archived" / "This account is not archived" |
| Domain already used (P2002 on `companyId, normalizedDomain`, archived accounts included) | 409 | field `website`: "Another account already uses this domain" (no name or id, Q3) |
| Tag name race (P2002 on Tag) | retried once inside the transaction, then 409 |
| Anything else | 500 | "Failed to save account" / "Failed to load accounts" (logged with `describeError`) |

## 5. Service rules

**Scope.** Every read and write starts from `{ companyId: user.companyId, ...ownerScope(user, PermissionModule.ACCOUNTS) }`. Single-record paths load with that `where` (not by id alone), so a missing or out-of-scope id gives 404. Lists add `archivedAt: null` unless `archived=true`. `owner-options` uses `scopeUserIds` for the requested module. Duplicate matches outside scope add to `hiddenCount` only.

**Ownership.** On create, `ownerId = createdById = user.id`. No route in 06 changes `ownerId` (Q5).

**Status.** Create sets `PROSPECT`. No route in 06 changes `status` (Q6). Later the `payment.recorded` / `engagement.activated` listener in `accounts` sets `ACTIVE`.

**Normalization** (`server/src/common/normalize/domain.ts` and `company-name.ts`, pure functions, unit-tested later, reused by leads and contacts):
- `normalizeDomain(input)`: trim, lowercase; add `http://` if there is no scheme; parse with the native `URL`; take `hostname` (punycode for IDN); strip a trailing dot; strip one leading `www.`. Return `null` (field becomes invalid) for an IP address, `localhost`, no dot, or a label longer than 63 characters. Subdomains are kept (no public-suffix package is approved, Q2).
- If the normalized domain is in `FREE_MAIL_DOMAINS`, store `website` but set `normalizedDomain = null`. It takes part in neither uniqueness nor the duplicate check (Q2).
- `normalizeCompanyName(name)`: lowercase, `&` becomes `and`, punctuation becomes a space, collapse spaces, strip one trailing `LEGAL_SUFFIXES` entry, trim (Q4).
- TRN: digits only after removing spaces and dashes.

**Duplicates** (Q4): warn on an exact `normalizedName` match, on a `normalizedDomain` match, and on a `trn` match. Block only on domain (DB unique). Name and TRN never block. TRN is not unique because VAT groups share one TRN.

**Parent.** The parent must be in the same company, in scope, not archived, not self, and not a descendant. The ancestor walk (at most `ACCOUNT_PARENT_MAX_DEPTH`) runs in the update transaction under `pg_advisory_xact_lock` keyed on the company plus `'account-parent'`, the same pattern as the reporting-loop check in 04. Archiving a parent leaves its children linked. Detail shows the parent only if it is in scope (`parentHidden` otherwise).

**Tags.** `TagsService.resolveByNames(tx, companyId, userId, names)` (exported from `tags` module) finds tags by `normalizedName` or creates them. `AccountsService` replaces `EntityTag` rows for the account in the same transaction as the account write. Creating a tag needs only the account `create` or `edit` that the route already checks (Q7). Unused tags are not deleted in 06.

**Transactions.** Create and update (account row, tags, parent check) run in one `$transaction`. Archive and unarchive are single updates that check state (`updateMany` with `archivedAt: null` / `not: null` plus count) so they are race-safe.

**Archive.** Sets `archivedAt = now()`. Unarchive sets it to `null`. A domain collision cannot happen on unarchive, because archived rows keep their unique domain. Archived accounts are read-only and are excluded from lists, options and parent pickers by default.

**Invariants that apply (architecture.md):**
- "Controllers contain no Prisma calls and no business logic."
- "Every service method that touches owned records takes the current user and applies company + permission scope — never return unscoped data and rely on the frontend to filter."
- "`PrismaService` is the only way modules touch the database."
- "Every `POST`/`PATCH`/`DELETE` has a `class-validator` DTO." (archive and unarchive use `EmptyBodyDto`)
- "A record has exactly one owner; ownership changes go through the reassign flow and write `AuditLog`." (so no owner edits in 06)
- "Duplicate detection normalizes email (lowercase/trim), phone (E.164-style digits) and domain (lowercase, no `www.`) before comparison; uniqueness on normalized values is enforced per company where the model declares it."
- "Records are archived (`archivedAt`) rather than hard-deleted unless the entity explicitly allows deletion; archived records are excluded from lists and reports by default."
- "Modules communicate through domain events or provider interfaces; no module imports another module's repository or reaches into its tables." (accounts uses the exported `TagsService`; `EntityTag` account rows are written through it or inside the shared transaction it receives)

**Events.** None emitted or consumed in 06.

**AuditLog.** Not written in 06 (the writer arrives in 08). Log one line per mutation: `[accounts:create|update|archive|unarchive] actor=<id> account=<id> changes=<field names>`. Never log values (names, TRN, phone). Forward note for 08: add audit rows for account create, update and archive.

## 6. Frontend contract

Paths follow `CLAUDE.md`: `client/src/...`. Add `"Tag"` to `TAG_TYPES` in `client/src/lib/constants.ts`.

**`client/src/store/api/accountsApi.ts`**

| Endpoint | Kind | Tags |
| --- | --- | --- |
| `listAccounts` | query | provides `{Account, LIST}` + `{Account, id}` per item |
| `getAccount` | query | provides `{Account, id}` |
| `checkAccountDuplicates` | query (skip until a field has 2+ chars, 300 ms debounce) | provides `{Account, DUPLICATES}` |
| `listAccountOptions` | query | provides `{Account, OPTIONS}` |
| `createAccount` | mutation | invalidates `{Account, LIST}`, `{Account, OPTIONS}`, `{Account, DUPLICATES}`, `{Tag, OPTIONS}`, and `{Account, parentId}` when set |
| `updateAccount` | mutation | invalidates `{Account, id}`, `LIST`, `OPTIONS`, `DUPLICATES`, `{Tag, OPTIONS}`, old and new parent ids (old from the cached detail, new from the result) |
| `archiveAccount` / `unarchiveAccount` | mutation | invalidates `{Account, id}`, `LIST`, `OPTIONS`, `DUPLICATES`, `{Account, parent.id}` |

**`client/src/store/api/tagsApi.ts`**: `listTagOptions` provides `{Tag, OPTIONS}`. **`usersApi.ts`**: add `listOwnerOptions({ module, search })` providing `{User, OWNER_OPTIONS}`; user mutations that already invalidate `USER_OPTIONS` also invalidate it.

**Navigation.** `NAV_ITEMS` gets Accounts (`/accounts`, Hugeicons building icon, `requires: { module: "ACCOUNTS", action: "view" }`, not `mobilePrimary`, so it appears in the Menu drawer). `PAGE_META` gets `/accounts` with the title "Accounts". The detail page keeps that header title, and the record name is the record header's `h2` (Q15).

**Routes.**
- `client/src/app/(protected)/accounts/page.tsx`: shows `AccessDenied` when `ACCOUNTS.view` is missing, else `AccountsManagement`.
- `client/src/app/(protected)/accounts/[id]/page.tsx`: shows `AccessDenied` when `ACCOUNTS.view` is missing, else `AccountDetailView`.

**Components** (named exports; `components/accounts/` unless noted):
- `AccountsManagement`: one `ContentSurface` with the filter row, `AccountTable` and `ListPagination`, all state in the URL through `useUrlQuery`. Filters: search input (debounced), Status (`OptionSelect`), Owner (`OwnerSelect`; hidden when ACCOUNTS scope is OWN, else default "All in scope" with a "Me" shortcut, per ui-rules), Tag (`TagSelect` single), Industry (`OptionSelect`), View (`OptionSelect`: Active records / Archived). Sort through clickable column headers (Name, Updated) with `aria-sort`. "New account" button inside `PermissionGate ACCOUNTS create`.
- `AccountTable`: follows the `UserTable` pattern. Columns: Name (link to detail, domain below in `text-xs text-muted-foreground`), Status (`AccountStatusBadge`), Owner (with "(inactive)"), Industry, City, Tags (first 2 + "+N" outline badge), Updated (`date-fns` relative, full date in `title`), Actions menu (Edit, Archive or Unarchive from `actions`, `aria-label="Actions for <name>"`).
- `AccountStatusBadge`: Badge `outline` for Prospect, `default` for Active, `secondary` for Paused, `destructive` for Churned, each with an icon and text label (there are no `status-*` tokens yet, so the ui-tokens fallback applies).
- `AccountFormSheet`: shadcn `Sheet` (right side, scrollable) for create and edit. Sections: Company (name, website, industry, size, phone), Registration (TRN, trade licence), Address, Parent (`AccountSelect`), Tags (`TagPicker`). Labels visible; API `fieldErrors` mapped next to fields with `role="alert"`; submit disabled while pending; state resets on close. Shows `DuplicateWarning` below the name, website and TRN fields. On create success it navigates to the detail page; on edit success it closes with a toast.
- `components/common/DuplicateWarning` (registers the planned pattern): an inline panel listing matches (name, domain, owner, reasons, "Archived" badge) with an **Open** link (new tab); `hiddenCount > 0` adds "N more matching accounts are owned by people outside your scope". Create anyway = the normal submit, with no extra step. Link is not used for accounts. Live region `role="status"`.
- `components/common/OwnerSelect` (registers the planned pattern, Q14): a scoped combobox over `listOwnerOptions({ module })`, server search, 300 ms debounce, the `UserCombobox` behaviour. Filter mode only in 06; 08 adds assign mode.
- `components/common/TagPicker` (multi, create-on-type "Create tag ‹name›") and `TagSelect` (single, for the filter), both over `listTagOptions`. Use the installed combobox multiple / chips variant if present, else ask.
- `AccountSelect`: single combobox over `listAccountOptions`, `excludeId` = the current account.
- `AccountDetailView`: an error or 404 shows a destructive `Alert` "Account not found" with a link back to `/accounts`. Loading shows `Skeleton`. Layout: a record-header `ContentSurface` (h2 name `text-2xl font-semibold tracking-tight`, status badge, owner, archived banner, actions Edit / Archive / Unarchive gated by `actions`), then a two-column grid (`lg:grid-cols-[minmax(0,1fr)_20rem] gap-6`). Left: a `ContentSurface` with `Tabs`, Overview only in 06 (Q13), showing details, registration and address as a definition list, "Not set" muted. Right: a summary `ContentSurface` (owner, created by and date, tags, parent or "Parent account outside your scope", child accounts as links). Panels are siblings, never nested.
- `ArchiveAccountDialog`: `AlertDialog` "Archive <name>? It will be hidden from lists until someone unarchives it." Confirm label "Archive account". Unarchive needs no confirmation.

**States.** The list: 5 `Skeleton h-10` rows with `aria-busy`; empty with no filters shows "No accounts yet." plus "New account" (if permitted); empty with filters shows "No accounts match these filters." plus Clear filters; an error shows a destructive `Alert` with Retry; `isFetching` keeps the old rows and disables pagination. Pickers show "Searching…" and "No results.".

**shadcn primitives to install (CLI):** `tabs`. Check `combobox` for multiple/chips support before building `TagPicker`; install `popover` only if the combobox needs it.

## 7. Tests

Per the developer process: no automated tests in this feature. The orchestrator runs `tsc`, lint, build and unit `npm test` on both apps. Manual checklist for the developer:

1. Migrations apply. `prisma migrate diff` is empty. The seed runs twice with no duplicates (8 accounts, 2 tags).
2. **Scope.** Create users with the built-in roles: Sales A and Sales B (team T, manager M), Admin, Super Admin. Sales A creates account X, Sales B creates Y.
   - Sales A sees only X in the list and has no owner filter. Opening `/accounts/<Y id>` shows "Account not found" (API 404).
   - M sees X and Y, and the owner filter lists M, A and B only.
   - Admin and Super Admin see every account, including the seeded ones.
   - Sales A has no Archive action, and `POST /accounts/<X>/archive` returns 403.
   - A role with ACCOUNTS view but no USERS view still gets owner options. A role with no ACCOUNTS view gets `AccessDenied` on `/accounts`, has no nav item, and `GET /accounts` returns 403.
3. **Domain.** Create with `https://www.Acme.ae/about`; the stored domain is `acme.ae`. A second account with `acme.ae` is rejected with 409 on the website field, also when the first is archived and also when it belongs to another owner (no name is shown). `gmail.com` is accepted twice (no domain stored). `localhost` and `1.2.3.4` are rejected with 400.
4. **Duplicates.** Typing "Acme Trading L.L.C." warns about "ACME Trading LLC". A matching TRN warns. Sales A sees "1 more matching account…" for B's account, with no name. Create anyway works for name and TRN.
5. **TRN.** `100-1234-5678-9003` is saved as 15 digits; 14 digits are rejected.
6. **Tags.** Create "Vat" while "VAT" exists, and it reuses "VAT". An 11th tag is rejected. The tag filter works.
7. **Parent.** X → parent Y (as M). Making Y's parent X is rejected as a loop. Sales A on X sees "Parent account outside your scope".
8. **Archive.** As Admin, archive X: it is gone from the default list, shown under Archived, read-only, and PATCH returns 409. Unarchive restores it.
9. **UI.** Keyboard through the filters, table, sheet and dialog; check light and dark themes, mobile Menu drawer entry, horizontal table scroll on mobile, and that the header title reads "Accounts" on both pages.

## 8. Work split

1. Resolve section 9 with the developer, then update sections 3 to 6.
2. `db-schema`: models, the two migrations, `seedDevAccounts`.
3. In parallel, once 2 is merged and Prisma Client is generated:
   - `backend-api`: `common/normalize/*`, constants, `tags` module, `accounts` module, `GET /users/owner-options`.
   - `frontend-ui`: types, constants, `accountsApi` / `tagsApi` / owner options, nav and `PAGE_META`, pages and components, `npx shadcn@latest add tabs`.
4. `test-writer`: not run (developer process). Normalizer unit specs and the scope e2e are added to the combined test pass list in `progress-tracker.md`.
5. Orchestrator checks, developer manual test (section 7), one `invariant-reviewer` pass, then `docs-keeper` (build-plan, progress-tracker, ui-registry: `AccountTable`, `AccountStatusBadge`, `AccountFormSheet`, `DuplicateWarning`, `OwnerSelect`, `TagPicker`, record detail layout; code-standards Tag type and module list; architecture repo tree adds `tags/`).

## 9. Open questions

**Resolved 2026-12-14:** the developer accepted every recommended answer (Q1–Q18). Q6: status read-only (PROSPECT) in 06. Q7: the small `tags` server module is approved. Q9: use a sensible default industry list in code (no further confirmation needed). Q15: header keeps "Accounts"; account name is the record heading.

Each one has a recommendation. Sections 3 to 6 assume the recommendation.

1. **Required fields.** *Recommend:* only `name` is required. Everything else is optional, because prospects often arrive with little data.
2. **Domain normalization.** *Recommend:* lowercase, strip scheme, path, port and one leading `www.`; keep subdomains (`dubai.acme.com` ≠ `acme.com`), since collapsing them needs a public-suffix package that is not on the approved list; reject IPs and `localhost`. Free-mail domains (gmail.com etc., constant list) are **allowed** as a website but stored with `normalizedDomain = null`, so they never collide or match.
3. **Domain conflict.** *Recommend:* **block** (DB unique, 409), including archived accounts and accounts outside the user's scope. The message gives no name or id of the other account.
4. **Duplicate warning.** *Recommend:* **warn, never block** on an exact normalized-name match (legal suffixes such as LLC / L.L.C. / FZE / FZCO / DMCC stripped) and on a TRN match. Domain matches warn while typing and block on save. Out-of-scope matches show a count only. Fuzzy (`pg_trgm`) matching waits until measured.
5. **Owner and default owner.** *Recommend:* the creator owns the account. There is no owner field on create or edit in 06. Changing the owner (single and bulk, `ACCOUNTS.assign`, AuditLog) is feature 08, which the invariant "ownership changes go through the reassign flow and write `AuditLog`" requires. An Admin creating on behalf of a rep reassigns after 08.
6. **Status.** *Recommend:* create always sets `PROSPECT`, and status is **read-only** in 06. Per architecture, `ACTIVE` comes from the first payment, and PAUSED / CHURNED apply to clients, so manual changes are decided with onboarding and billing. The alternative is to let `ACCOUNTS.edit` set any status now, for existing clients entered before billing exists; that would mean `/clients` later shows accounts with no engagement. **Developer to choose.**
7. **Tags.** *Recommend:* free text with create-on-the-fly for anyone with account create or edit; company-unique case-insensitive; max 10 per account and 40 characters; no colour in 06 (`color` null, outline badges). Rename, colour, merge and delete are admin-managed in feature 09's settings page. This adds a small `tags` server module (and `tagsApi`), which is **not in the architecture repo tree**. Approve adding `tags/` to the tree?
8. **Archive vs delete, and who unarchives.** *Recommend:* archive only, no hard delete in v1. Archive and unarchive both need `ACCOUNTS.delete` plus scope (by seed: Admin and Super Admin; Manager and Sales cannot). Archived accounts are read-only. Should Managers get archive? That is a role-matrix change (Super Admin), not a code change.
9. **Industry and size.** *Recommend:* fixed code lists (section 4.2), stored as plain strings (not a Postgres enum), so they can move to a `Setting` key later without a migration. Alternative: free text. Confirm the industry list with the firm.
10. **TRN and trade licence.** *Recommend:* TRN optional, exactly 15 digits after stripping spaces and dashes (the UAE format), **not unique** (VAT groups share one TRN), warns on match. Trade licence: free text, at most 50 characters, no format check (formats differ by emirate and free zone).
11. **Phone on Account.** db-schema.md does not list it. *Recommend:* add an optional raw `phone` (display only, no normalization or dedupe, because the phone default country is still an open decision). No general email on Account; emails live on Contacts.
12. **Address fields.** *Recommend:* `addressLine1`, `addressLine2`, `city`, `region` (emirate / state, free text), `postalCode`, `country` (ISO-2, default `AE` when any address field is filled). A single address only, with no separate billing address. Billing details come with onboarding.
13. **Detail page tabs.** *Recommend:* Overview only now. Contacts (07), Deals (13), Timeline (14), Tasks (15) and Files (16) each add their tab when built. No empty placeholder tabs. The link to `/clients/[id]` arrives with the clients feature.
14. **OwnerSelect, DataTable and owner options.** *Recommend:* build `OwnerSelect` now in filter mode (ui-rules requires the owner filter), backed by a new `GET /users/owner-options?module=` (`@AuthenticatedOnly` plus a service check of `<module>.view`, scoped by `scopeUserIds`), because `/users/options` needs `USERS.view`, which Sales lacks. 08 adds assign mode. Do **not** build the generic `DataTable` yet: `AccountTable` follows the `UserTable` pattern, and `DataTable` is extracted when bulk actions arrive (08) and a second CRM list exists (07).
15. **Detail page title.** `getPageMeta` is a static route map, so the header reads "Accounts" on `/accounts/[id]`, and the account name is an `h2` in the record header at page-title size. *Recommend:* accept this. The alternative is extending `getPageMeta` to dynamic titles, which changes a 05 pattern.
16. **Parent account.** *Recommend:* include it now (it is in db-schema.md): optional, same company, in scope, not archived, no loops (10-level walk under an advisory lock). An out-of-scope parent is shown as "Parent account outside your scope". Alternative: defer to a later feature.
17. **Seed.** *Recommend:* about 8 sample `PROSPECT` accounts and 2 tags, owned by the seeded Super Admin, **dev only** (skipped when `NODE_ENV=production`), idempotent. Seeding no other users or statuses keeps the "ACTIVE only via payment" rule intact.
18. **Create and edit surface.** *Recommend:* a right-side `Sheet` (about 15 fields, fits better than a Dialog, keeps the list in context). Alternative: full pages `/accounts/new` and `/accounts/[id]/edit`.

No new package is needed. Domain parsing uses the native `URL`, and no public-suffix library is planned (see Q2).
