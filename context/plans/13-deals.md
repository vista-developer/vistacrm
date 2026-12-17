# 13 Deals

Build-plan item: Phase 4, feature 13. "CRUD, kanban + list, stage history, lost reason; lead conversion option to create a deal."

> Changed 2026-12-17 (developer decision): the "Create a deal" checkbox is gone. `newDeal` is required, and converting a lead always creates a deal. Staff who cannot create deals (or not for the lead's assignee) cannot convert; they are told to ask an admin. This overrides every "optional" mention below.

**Status of this contract:** confirmed by the developer on 2026-12-16. The answers are recorded in section 9.

**Already in place:** `DEALS` permission module (seeded for every role), `Deal` and `DealStageHistory` tag types, the `pipelines` module and seed, `StageBadge`, `TagsService.replaceLinks`, `UsersService.lockAssignee`, `AccountsService.lockForLink`, `OwnershipService`, `AuditService`, the leads list, board and detail page. There is no `Deal` or `Setting` model and no `settings` module.

---

## 1. Goal

A **Deals** page shows deals as a board (one column per stage) or a list. Staff add a deal for a company, drag it between stages with Undo, mark it lost with a reason, reopen it, reassign it and open its page. Converting a lead can create its deal in the same step. The company page lists the company's deals. Nobody can set a deal to Won by hand. A deal's value is the price of one period and is shown as `AED 1,000/m`, `/q` or `/y`, or plain for one-time work. AED and USD are available from the start, and **Settings > Currencies** adds more without a code change.

## 2. Scope

**In:** `Deal`, `DealStageHistory`, the `deals` module, board, list, detail page, stage history, lost reason, tags, reassign and hand-over, archive, History, deal in lead conversion, Deals tab on the company page, refusing to remove a stage that has deals, the billing period of a deal, the `Setting` model with its first key `CURRENCY`, and the Currencies settings page.

**Left for later**

| What | Feature |
| --- | --- |
| Notes, calls and timeline on a deal (`Activity.dealId`) | 14 |
| Tasks on a deal | 15 |
| Files on a deal (`Attachment.dealId`) | 16 |
| Telling the assigned person that someone else moved the deal | 17 |
| Quotations; moving to Awaiting Payment on acceptance | 19 (proforma 20) |
| Service packages and their prices per period (a deal then takes both from its package) | 18 |
| Onboarding from a deal | 21 |
| Moving to Won on the first payment; `deal.won`; moving a won deal back | 22 |
| Forecast, value totals, conversion reports. **26 must handle periods and currencies:** never add a monthly price to a yearly one, or AED to USD, without a rule the developer has agreed | 26 |
| Export, global search | 27 |

Also out: several pipelines, converting between currencies, any sum across currencies or periods (no yearly total either), other settings keys, bulk stage moves, a Deals tab on the contact page, duplicate warnings for deals.

## 3. Prisma changes

```prisma
// Shared: services, packages, quotations and engagements use it later.
enum BillingInterval {
  ONE_TIME
  MONTHLY
  QUARTERLY
  YEARLY
}

enum DealLostReason {
  PRICE_TOO_HIGH
  CHOSE_ANOTHER_FIRM
  NO_RESPONSE
  NOT_NEEDED_NOW
  SERVICE_NOT_OFFERED
  OTHER
}

model Deal {
  id                String          @id @default(uuid()) @db.Uuid
  companyId         String          @db.Uuid
  ownerId           String          @db.Uuid
  createdById       String          @db.Uuid
  title             String
  accountId         String          @db.Uuid
  primaryContactId  String?         @db.Uuid
  pipelineId        String          @db.Uuid
  stageId           String          @db.Uuid
  // Price of ONE billing period. Null: not known yet.
  amount            Decimal?        @db.Decimal(14, 2)
  // No default here: the service fills it from the CURRENCY setting.
  currency          String          @db.Char(3)
  billingInterval   BillingInterval @default(ONE_TIME)
  expectedCloseDate DateTime?       @db.Date
  // Set while the stage is Won or Lost.
  closedAt          DateTime?       @db.Timestamptz(3)
  lostReason        DealLostReason?
  lostNote          String?
  archivedAt        DateTime?       @db.Timestamptz(3)
  createdAt         DateTime        @default(now()) @db.Timestamptz(3)
  updatedAt         DateTime        @updatedAt @db.Timestamptz(3)

  company        Company            @relation(fields: [companyId], references: [id], onDelete: Restrict)
  owner          User               @relation("DealOwner", fields: [ownerId], references: [id], onDelete: Restrict)
  createdBy      User               @relation("DealCreator", fields: [createdById], references: [id], onDelete: Restrict)
  account        Account            @relation(fields: [accountId], references: [id], onDelete: Restrict)
  primaryContact Contact?           @relation(fields: [primaryContactId], references: [id], onDelete: Restrict)
  pipeline       Pipeline           @relation(fields: [pipelineId], references: [id], onDelete: Restrict)
  // Two columns, so a stage of another pipeline is impossible.
  stage          PipelineStage      @relation(fields: [stageId, pipelineId], references: [id, pipelineId], onDelete: Restrict)
  stageHistory   DealStageHistory[]
  tags           EntityTag[]
  sourceLead     Lead?              @relation("ConvertedDeal")

  @@index([companyId, ownerId])
  @@index([companyId, archivedAt])
  @@index([companyId, stageId])
  @@index([companyId, createdAt])
  @@index([accountId])
  @@index([primaryContactId])
  @@index([stageId, pipelineId])
}

// Append-only: a database trigger rejects UPDATE, DELETE and TRUNCATE.
model DealStageHistory {
  id          String   @id @default(uuid()) @db.Uuid
  companyId   String   @db.Uuid
  dealId      String   @db.Uuid
  // Null on the first row, written when the deal is created.
  fromStageId String?  @db.Uuid
  toStageId   String   @db.Uuid
  changedById String   @db.Uuid
  changedAt   DateTime @default(now()) @db.Timestamptz(3)

  company   Company        @relation(fields: [companyId], references: [id], onDelete: Restrict)
  deal      Deal           @relation(fields: [dealId], references: [id], onDelete: Restrict)
  fromStage PipelineStage? @relation("DealStageFrom", fields: [fromStageId], references: [id], onDelete: Restrict)
  toStage   PipelineStage  @relation("DealStageTo", fields: [toStageId], references: [id], onDelete: Restrict)
  changedBy User           @relation("DealStageChanger", fields: [changedById], references: [id], onDelete: Restrict)

  @@index([dealId, changedAt])
  @@index([companyId, changedAt])
  @@index([fromStageId])
  @@index([toStageId])
  @@index([changedById])
}

// Company-level options. Keys are a TypeScript union, so a new key needs no migration.
model Setting {
  id        String   @id @default(uuid()) @db.Uuid
  companyId String   @db.Uuid
  key       String
  value     Json
  createdAt DateTime @default(now()) @db.Timestamptz(3)
  updatedAt DateTime @updatedAt @db.Timestamptz(3)

  company Company @relation(fields: [companyId], references: [id], onDelete: Restrict)

  @@unique([companyId, key])
}
```

Changes to existing models:

- `PipelineStage`: `@@unique([id, pipelineId])` (target of the two-column key) and back-relations.
- `EntityTag`: `dealId String? @db.Uuid`, relation `onDelete: Cascade`, `@@unique([tagId, dealId])`, `@@index([dealId])`.
- `Lead`: `convertedDealId String? @unique @db.Uuid`, relation `"ConvertedDeal"`, `onDelete: Restrict`.
- `AuditEntity`: add `DEAL` and `SETTING` at the end.
- Back-relations on `Company`, `User`, `Account`, `Contact`, `Pipeline`.

**Migrations** (apply as in plan 12: `migrate diff` to a file, read the SQL, `migrate deploy`, `generate`):

1. `20261216180000_add_deals`: generated. Stop and report if it contains a `DROP`.
2. `20261216180100_add_deals_constraints`: raw SQL. Its only drops are the two checks it replaces.

```sql
ALTER TABLE "Deal"
  ADD CONSTRAINT "Deal_title_not_blank" CHECK (btrim("title") <> ''),
  ADD CONSTRAINT "Deal_amount_not_negative" CHECK ("amount" IS NULL OR "amount" >= 0),
  ADD CONSTRAINT "Deal_currency_format" CHECK ("currency" ~ '^[A-Z]{3}$'),
  ADD CONSTRAINT "Deal_lost_is_closed" CHECK ("lostReason" IS NULL OR "closedAt" IS NOT NULL),
  ADD CONSTRAINT "Deal_lost_note_needs_reason" CHECK ("lostNote" IS NULL OR "lostReason" IS NOT NULL),
  ADD CONSTRAINT "Deal_other_needs_note" CHECK (
    "lostReason" IS DISTINCT FROM 'OTHER' OR btrim(coalesce("lostNote", '')) <> '');

ALTER TABLE "Setting" ADD CONSTRAINT "Setting_key_format" CHECK ("key" ~ '^[A-Z][A-Z_]*$');

ALTER TABLE "DealStageHistory" ADD CONSTRAINT "DealStageHistory_real_move"
  CHECK ("fromStageId" IS NULL OR "fromStageId" <> "toStageId");

CREATE FUNCTION "deal_stage_history_append_only"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'DealStageHistory is append-only';
END;
$$;
CREATE TRIGGER "DealStageHistory_no_change" BEFORE UPDATE OR DELETE ON "DealStageHistory"
  FOR EACH ROW EXECUTE FUNCTION "deal_stage_history_append_only"();
CREATE TRIGGER "DealStageHistory_no_truncate" BEFORE TRUNCATE ON "DealStageHistory"
  FOR EACH STATEMENT EXECUTE FUNCTION "deal_stage_history_append_only"();

ALTER TABLE "EntityTag"
  DROP CONSTRAINT "EntityTag_exactly_one_link",
  ADD CONSTRAINT "EntityTag_exactly_one_link"
    CHECK (num_nonnulls("accountId", "contactId", "leadId", "dealId") = 1);

-- A converted lead may have a deal; any other lead has none. Existing rows already satisfy this.
ALTER TABLE "Lead"
  DROP CONSTRAINT "Lead_conversion_targets",
  ADD CONSTRAINT "Lead_conversion_targets" CHECK (
    ("status" = 'CONVERTED' AND num_nonnulls("convertedAt", "convertedAccountId", "convertedContactId") = 3)
    OR ("status" <> 'CONVERTED'
      AND num_nonnulls("convertedAt", "convertedAccountId", "convertedContactId", "convertedDealId") = 0));
```

`closedAt` against the stage type, and Lost needing a reason, cannot be checked in SQL because the type is in another table. The service enforces both (5.4).

**Seed, every environment:** `prisma/seed/seed-settings.ts`, called from `run-seed.ts` and reported in the seed summary. It creates the `CURRENCY` row with `{ "default": "AED", "active": ["AED", "USD"] }` **only if the row is missing**, and never changes an existing one. The value comes from the shared constant `DEFAULT_CURRENCY_SETTING`.

**Seed, development only:** `prisma/seed/seed-dev-deals.ts`, like the other dev seeds. About 8 deals on the seeded companies, spread over Proposal, Negotiation, Awaiting Payment and Lost, **none Won**, with a mix of AED and USD and of all four periods. Use fixed v4 ids so a second run skips them. Each gets its history rows. Skip if there is no pipeline or company.

## 4. API contract

Envelope `{ success, data }`. Ids are UUID v4. Money is a decimal string (`"12500.00"`), never a number. Dates are `YYYY-MM-DD`.

### 4.1 Types (mirrored in `client/src/types/index.ts`)

```ts
type StageRef = { id: string; name: string; type: PipelineStageType; systemKey: 'AWAITING_PAYMENT' | null };

type DealListItem = {
  id: string;
  title: string;
  amount: string | null;                                             // price of one period
  currency: string;
  billingInterval: BillingInterval;
  expectedCloseDate: string | null;
  stage: StageRef;
  account: AccountRef | null;                                        // null: a company the reader cannot see
  contact: { id: string; name: string; archived: boolean } | null;
  contactHidden: boolean;                                            // has a contact the reader cannot see
  lostReason: DealLostReason | null;
  lostNote: string | null;
  closedAt: string | null;
  owner: UserRef;
  tags: TagRef[];
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
  actions: { edit: boolean; move: boolean; reassign: boolean; archive: boolean; unarchive: boolean };
};
type DealDetail = DealListItem & { createdBy: UserRef };

type DealBoard = { columns: { stage: StageRef; items: DealListItem[]; total: number }[] };
type DealStageMove = { id: string; from: StageRef | null; to: StageRef; by: UserRef; at: string };

type CurrencyOptions = { default: string; active: string[] };           // ISO 4217 codes
type CurrencySettings = CurrencyOptions & { available: string[] };      // supported, not active, sorted
```

`actions.edit` = `DEALS.edit` and not archived. `actions.move` = `edit` and the stage is not Won. The other actions are computed as for leads.

### 4.2 Routes

| Method | Path | Permission | Input | `data` |
| --- | --- | --- | --- | --- |
| GET | `/deals` | DEALS view | `ListDealsDto` | `Paginated<DealListItem>` |
| GET | `/deals/board` | DEALS view | `DealBoardDto` | `DealBoard` |
| GET | `/deals/:id` | DEALS view | | `DealDetail` |
| GET | `/deals/:id/history` | DEALS view | `HistoryQueryDto` | `Paginated<HistoryItem>` |
| GET | `/deals/:id/stage-history` | DEALS view | `HistoryQueryDto` | `Paginated<DealStageMove>`, newest first |
| POST | `/deals` (201) | DEALS create | `CreateDealDto` | `DealDetail` |
| PATCH | `/deals/:id` | DEALS edit | `UpdateDealDto` | `DealDetail` |
| PATCH | `/deals/:id/stage` | DEALS edit | `MoveDealStageDto`, optional `If-Match` | `DealDetail` |
| POST | `/deals/:id/archive`, `/unarchive` (200) | DEALS delete | `EmptyBodyDto` | `DealDetail` |
| GET | `/pipelines/default/stages` | **DEALS view** | | `StageRef[]`, current stages in order |
| GET | `/settings/currencies/options` | **DEALS view** | | `CurrencyOptions` |
| GET | `/settings/currencies` | SETTINGS configure | | `CurrencySettings` |
| POST | `/settings/currencies` (200) | SETTINGS configure | `CurrencyCodeDto` | `CurrencySettings`; already active: no change |
| PUT | `/settings/currencies/default` | SETTINGS configure | `CurrencyCodeDto` | `CurrencySettings` |
| DELETE | `/settings/currencies/:code` | SETTINGS configure | `CurrencyCodeDto` as params | `CurrencySettings`; already off: no change |

Declare `board` before `:id`. The other `/pipelines` routes keep Configure.

Changed routes:

- `POST /leads/:id/convert` accepts an optional `newDeal`. `LeadDetail.conversion` gains `deal: ConversionRef | null` (null when there is none or the reader cannot see it).
- `GET /lead-conversions` accepts `entity=DEALS`.
- `/records/*` and `/users/assignee-options` accept `DEALS`.
- `DELETE /pipelines/:id/stages/:stageId` can return the new 409 below.

### 4.3 DTOs and constants

`common/constants.ts`, mirrored in the client: `DEAL_TITLE_MAX_LENGTH = 160`, `DEAL_LOST_NOTE_MAX_LENGTH = 500`, `DEAL_TAGS_MAX = 10`, `DEAL_BOARD_LIMITS = [25, 50, 100]`. `REASSIGN_ENTITIES` gains `'DEALS'`.

`server/src/settings/currencies.ts` (pure): `SUPPORTED_CURRENCIES`, a fixed map of active ISO 4217 codes to their number of decimals (0 or 2), and `DEFAULT_CURRENCY_SETTING`. Currencies with 3 or 4 decimals do not fit `Decimal(14,2)` and are left out: BHD, IQD, JOD, KWD, LYD, OMR, TND, CLF, UYW. So are metals, funds and test codes (XAU, XXX and similar). The client never copies this list; it gets the codes from the API and the names from `Intl.DisplayNames`.

- **`DealFieldsDto`** (shared with conversion): `title` (`collapseSpaces`, `@IsString @IsNotEmpty @MaxLength(160)`); `amount?: string | null` (`emptyToNull`, `@IsOptional @IsString @Matches(/^\d{1,12}(\.\d{1,2})?$/)`, "Enter an amount like 12500 or 12500.50"); `expectedCloseDate?: string | null` (`emptyToNull`, `@IsOptional @Matches(/^\d{4}-\d{2}-\d{2}$/) @IsISO8601({ strict: true })`). Past dates are allowed.
- Also in `DealFieldsDto`: `currency?` (`@IsIn` of the supported codes, null rejected; left out on create: the default currency) and `billingInterval?` (`@IsEnum(BillingInterval)`, null rejected; left out on create: `ONE_TIME`).
- **`CurrencyCodeDto`**: `code` (trimmed and upper-cased, `@IsString`, `@IsIn` of the supported codes, "Choose a currency from the list").
- **`CreateDealDto extends DealFieldsDto`**: `accountId` (`@IsUUID('4')`), `primaryContactId?` (nullable UUID), `ownerId?` (UUID), `tagIds?`, `tagNames?` (rules of `CreateLeadDto`, max 10). No stage.
- **`UpdateDealDto`**: the same fields, all optional, without `ownerId`. `title`, `accountId` and the tag lists reject null (`ValidateIf` pattern of `UpdateLeadDto`). At least one field.
- **`MoveDealStageDto`**: `stageId` (UUID), `lostReason?` (`@IsEnum`, null rejected), `lostNote?: string | null` (`emptyToNull`, max 500).
- **`ListDealsDto`**: `page`, `limit` (max 100, default 25), `search` (max 120), `stageIds`, `ownerIds`, `accountIds`, `tagIds` (comma lists, max 50, UUID), `archived`, `sort` in `title`, `expectedCloseDate`, `createdAt`, `updatedAt` and their `-` forms, default `-createdAt`. There is no sort by value: it would mix currencies and periods.
- **`DealBoardDto`**: the same filters and sort without `page`. `limit` in `DEAL_BOARD_LIMITS`, default 25, applies to every column.
- **`ConvertLeadDto.newDeal?`**: `ValidateIf` not undefined, `@IsObject @ValidateNested @Type(() => DealFieldsDto)`.

### 4.4 Errors

| Case | Status | Message |
| --- | --- | --- |
| DTO validation; no field sent | 400 | field errors; "Change at least one field" |
| Company missing, hidden or archived | 400 | `accountId`: existing `lockForLink` message |
| Contact missing, hidden, archived or of another company | 400 | `primaryContactId`: "Choose an active contact of this company" |
| Currency not supported, or turned off and newly chosen | 400 | `currency`: "Choose one of the active currencies" |
| Amount with decimals in a currency without them (JPY) | 400 | `amount`: "This currency has no decimals" |
| Moving to Lost without a reason | 400 | `lostReason`: "Choose a reason" |
| Reason Other without a note | 400 | `lostNote`: "Add a short note" |
| Reason or note with any other stage | 400 | `lostReason`: "A reason is only for lost deals" |
| Assigning to someone else without DEALS assign | 403 | guard default |
| Deal missing, out of scope or another tenant's | 404 | "Deal not found" |
| Moving to Won | 409 | "A deal is won when its first payment is recorded" |
| Moving a won deal | 409 | "A won deal cannot be moved" |
| Target stage unknown, removed or in another pipeline | 409 | "This stage no longer exists. Reload and try again" |
| Editing or moving an archived deal | 409 | "Unarchive this deal before changing it" |
| Already archived / not archived | 409 | as leads, with "deal" |
| No default pipeline | 409 | "Deal stages are not set up yet" |
| `If-Match` does not match | 412 | "This deal was changed by someone else, so nothing was changed." |
| Deadlock after one retry, or the company changed between read and lock | 409 | "This deal was just changed by someone else. Reload and try again" |
| **Removing a stage that has deals** | 409 | "There are still deals in this stage, possibly archived ones. Move them to another stage first" |
| Conversion: creating a deal for another person without DEALS assign | 403 | "You can't create a deal for another person. Turn off the deal, or ask an admin to convert this lead" |
| Making a currency that is not active the default | 409 | "Add this currency first" |
| Turning off the default currency (so the last one can never be turned off) | 409 | "This is the default currency. Make another one the default first" |
| `CURRENCY` value in the database is not valid | 500 | "Failed to load currencies"; the log names the key and company id |
| Anything else | 500 | "Failed to load deals" / "Failed to save deal" |

The stage message carries no count, because the admin's role may not see every deal.

## 5. Service rules

### 5.1 Scope and what a deal reveals

- Every query uses `companyId` and `ownerScope(user, DEALS)`. Seeing a deal's company does not give access to the deal, and the reverse.
- **Company:** shown only with ACCOUNTS view and the company's owner inside the reader's ACCOUNTS scope (`resolveAccount` logic of contacts). Otherwise `account: null`, shown as "A company you can't see". No name, no id.
- **Contact:** the same rule with CONTACTS; otherwise `contact: null, contactHidden: true`.
- `accountIds` without ACCOUNTS view, or for a hidden company, matches nothing. Search matches the deal title, and the name of **visible** companies only.
- **Archived company or contact:** existing deals keep it, show an "Archived" label and stay editable and movable. It cannot be chosen for a new link. Archiving a company does not archive its deals.
- A contact who later moves to another company stays on the deal until someone changes it.
- Sales cannot archive deals (no Delete). Service Staff have no deals access.

### 5.2 Create and edit

- `create`: assigned to the creator unless `ownerId` is sent (needs assign, then `lockAssignee(…, ['DEALS'], 'ownerId')`). The stage is always the first stage. Writes the deal, the first `DealStageHistory` row (`fromStageId` null), tags and `deal.created`.
- `createWithin(tx, user, fields, ownerId)` is the shared body. The caller has already locked and checked the company, contact and assignee. Used by `create` and by conversion.
- `update`: a link is validated only if its id really changes, so a deal with a hidden or archived company can still be edited. If the company changes and no contact is sent, the contact is cleared. The new contact must belong to the resulting company.
- New `ContactsService.lockForLink(tx, user, contactId, accountId)`: CONTACTS view, in scope, active, `accountId` equal, locked `FOR SHARE`.
- **Currency:** `create` uses the sent currency, which must be active, or the default. `update` checks "active" only when the code really changes, so a deal in a turned-off currency stays editable and keeps it. Changing the currency or period never recalculates the amount.
- The decimals rule is checked on the resulting amount and currency whenever either one changes.
- `updatedAt` always increases, as in `LeadsService.update`, because Undo compares it.

### 5.2a Currency setting (`server/src/settings/`, exports `SettingsService`)

- `currencies(companyId, tx?)` is the only reader. A pure `parseCurrencySetting(value)` checks the JSON: an object, `active` a non-empty list of unique supported codes, `default` one of them. A missing row gives `DEFAULT_CURRENCY_SETTING`; an invalid one is never repaired or ignored, it is an error (4.4).
- Writes are one transaction: `lockCompany(tx, `${companyId}:settings`)`, read, apply a pure function (`addCurrency`, `makeDefault`, `turnOff`), upsert, audit. Two admins saving together both keep their change. No change means no write and no audit row.
- Changing the default affects new deals only. Turning a currency off changes no deal. A deal saved at the same moment as its currency is turned off keeps it, which is harmless, so deals take no lock on the setting.
- `GET /settings/currencies/options` reveals only codes, so DEALS view is enough. Every query uses the user's `companyId`.

### 5.3 Stages from the pipelines module

`PipelinesService` (exported) gains, and stays the only reader of stage rows for writes:

- `stageOptions(user)`: for `GET /pipelines/default/stages` and the board.
- `lockFirstStage(tx, companyId)`: first stage in display order, `FOR SHARE`. If nothing comes back because it was just removed, use the 409 "This stage no longer exists…".
- `lockStages(tx, companyId, pipelineId, ids)`: rows with `type` and `archivedAt`, ordered by id, `FOR SHARE`. Do not filter `archivedAt` in SQL; the caller checks it on the locked row.

`removeStage` sets `archivedAt` **first**, then looks for any deal in the stage (archived ones included) through the relation filter `pipelineStage.findFirst({ where: { id, deals: { some: {} } } })`, and throws to roll back. A deal being saved either committed before that check and is found, or waits for the stage lock and is refused. So no deal is ever in a removed stage.

### 5.4 Moving a deal

One transaction: lock the deal, check archived and `If-Match`, lock the old and new stage, then a pure function `resolveStageMove` in `deals/deal-stage.ts` decides.

| Move | Result |
| --- | --- |
| Open to another open stage, Awaiting Payment included (Q2) | stage changes |
| Open to Lost | needs a reason; `closedAt` = now |
| Lost to any open stage (reopen) | clears `closedAt`, `lostReason`, `lostNote` |
| Lost to Lost with another reason or note | updates them; **no** stage history row |
| Same stage, nothing to change | no write; returns the deal |
| Anything to Won | 409. There is no bypass, also not for Super Admin |
| Won to anything | 409 (feature 22 decides) |

- Every real stage change inserts one `DealStageHistory` row and one audit row in the same transaction.
- Undo is an ordinary move back with `If-Match`. It adds its own history row, because history is append-only.
- `UpdateDealDto` has no stage, so `/stage` is the only way to change it.
- Payments do not exist until 22, so **the Won column stays empty until then**.

### 5.5 Lead conversion

- Without `newDeal`, the request, checks, result and audit payload are exactly as today.
- With `newDeal`: needs DEALS view and create. `'DEALS'` joins the `creates` list, so `lockAssignee` also checks that the lead's assignee can hold deals. DEALS assign is needed if the lead belongs to someone else.
- `newDeal` takes title, amount, currency, period and expected close date, with the defaults and checks of 5.2.
- After the contact step: `deals.createWithin(tx, user, { ...newDeal, accountId, primaryContactId: contactId }, locked.ownerId)`. Then notes, files and `completeConversion(…, dealId | null)`. If any step fails, nothing is saved.
- **Idempotent:** an already converted lead returns its current result and never gets a second or a late deal. `convertedDealId` is unique as a backstop. Leads converted earlier keep no deal; staff add one from the company page.
- `lead.converted` gains `dealId` only when there is one.
- `LeadsModule`, `ConversionModule` and `OwnershipModule` import `DealsModule`. `DealsModule` imports Accounts, Contacts, Tags, Users, Pipelines, Settings and Audit, never Leads. `SettingsModule` imports only Audit.

### 5.6 Reassign, tags

- `DealsService implements OwnedRecords`, copied from leads, and is registered in `OwnershipService.domains`. Add labels to `ENTITY_LABELS`. Hand-over and deactivation then cover deals.
- Moving a company does not move its deals. `withContacts` is unchanged.
- `TagTarget` gains `{ dealId }`. Add DEALS to `TAGGED_MODULES`, `countLinks`, `withUsage`, `countByTag`, the "every company, contact, lead and deal" message, and `deals: number` to the tag merge and delete payloads. **The merge's `NOT EXISTS` gains `OR t."dealId" = s."dealId"`**, or merging fails on a deal with both tags.
- `RecordAccess` is not implemented yet: nothing hangs on a deal until 14 and 16.

### 5.7 Lock order

Assignee `User`, `CompanyRole`, `Lead`, `Account`, `Contact`, existing `Deal` rows, `PipelineStage` (by id), `Tag`, then inserts. Deals never take the pipelines or settings advisory lock.

`update` reads the deal first, locks a changed company and contact, then locks the deal and returns 409 if its `accountId` changed meanwhile (pattern of `ContactsService.update`). Transactions use `DEFAULT_TX_OPTIONS` (conversion keeps `BULK_TX_OPTIONS`). Retry once on deadlock, then 409.

### 5.8 Audit and History

- Actions: `deal.created` `{ ownerId }`, `deal.updated`, `deal.archived`, `deal.unarchived`, `deal.reassigned`. Entity `DEAL`.
- A stage move is `deal.updated`, as a status change is `lead.updated`. Allow-list: `title, amount, currency, billingInterval, expectedCloseDate, accountId, primaryContactId, stage, lostReason, lostNote, tags`.
- `stage` is the stage **name** at that moment, so no lookup is needed.
- `normalizeValue` turns numbers, dates and `Decimal` into null. Convert `amount` to a two-decimal string and the date to `YYYY-MM-DD` before `diffFields`.
- `primaryContactId` is stored as an id and resolved in the reader's CONTACTS scope, like company ids: new `ContactsService.resolveHistoryNames` and an optional contact resolver on `AuditService.history`. A hidden one sets `fromHidden` / `toHidden`.
- Settings: entity `SETTING`, `entityId` the `Setting` id, action `setting.updated`, allow-list `defaultCurrency, activeCurrencies`. It is recorded but not shown on a page, like other settings changes.
- Logs carry ids and field names only, never a title, amount or name.

### 5.9 Invariants that apply (architecture.md)

- "Every service method that touches owned records takes the current user and applies company + permission scope — never return unscoped data and rely on the frontend to filter."
- "A record has exactly one owner; ownership changes go through the reassign flow and write `AuditLog`."
- "Lead conversion is one transaction and is idempotent: a `CONVERTED` lead cannot be converted again."
- "A deal reaches WON only through its first recorded payment; manual moves to WON are rejected while no payment exists."
- "A deal's stage must belong to the deal's pipeline. Every stage change writes `DealStageHistory`; LOST requires `lostReason`; terminal stages set `closedAt`, and reopening clears it and records history."
- "`DealStageHistory` and `AuditLog` are append-only — no update or delete paths."
- "Records are archived (`archivedAt`) rather than hard-deleted unless the entity explicitly allows deletion; archived records are excluded from lists and reports by default."
- "Money uses `Decimal`, never floats."
- "Modules communicate through domain events or provider interfaces; no module imports another module's repository or reaches into its tables."
- "Every RTK Query mutation defines correct `invalidatesTags`."

**Events:** none; nothing consumes them yet.

## 6. Frontend contract

Paths are `client/src/...`. No package or shadcn component needs installing.

### 6.1 Generalise or copy

Do the first three rows first and check that Leads still works before building deals on them.

| Part | Decision |
| --- | --- |
| Move state of `useLeadBoard` (tokens, `begin`, `saved`, `discard`, `cancelUnsaved`, `isMoving`, timers, cleanup when hidden) | **Generalise** into `hooks/useBoardMoves.ts`, moved as it is with types `<Card, Column>`. `useLeadBoard` keeps its queries, column drawing and return value, so `LeadBoard` and `LeadsManagement` do not change |
| `LeadLayoutToggle` | **Generalise**: move to `components/common/LayoutToggle.tsx` |
| `useLeadLayout` | **Generalise** into `hooks/useStoredLayout.ts` with the storage key as a parameter. Leads keep `vista.leads.layout`; deals use `vista.deals.layout` |
| `lead-board.css` | Import as it is, same class names |
| `LeadBoard`, `LeadBoardColumn`, `LeadBoardCard`, `LeadsManagement`, `LeadTable`, `LeadFilters`, `LeadActionsMenu`, `LeadFormSheet`, `UnqualifyLeadDialog`, `LeadStatusPath`, `useChangeLeadStatus` | **Copy and adapt.** Statuses are a fixed list and stages are data, so one shared component would add risk to leads |
| `RecordHistory`, `ReassignDialog`, hand-over, `TagPicker`, `OwnerSelect`, `AccountSelect`, `ConvertedLeadRecords`, `StageBadge` | **Reuse**, extended for deals |

### 6.2 RTK Query: `store/api/dealsApi.ts` (new)

| Endpoint | Tags |
| --- | --- |
| `listDeals`, `getDealBoard` | provide `{Deal, LIST}` and each id |
| `getDeal` | provides `{Deal, id}` |
| `getDealHistory` | provides `{Deal, id}` |
| `listDealStageHistory` | provides `{DealStageHistory, id}` |
| `createDeal` | invalidates `{Deal, LIST}`, `{User, OWNED}`, `{Tag, OPTIONS}` |
| `updateDeal` | invalidates `{Deal, id}`, `{Deal, LIST}`, `{Tag, OPTIONS}` |
| `moveDealStage` | invalidates `{Deal, id}`, `{Deal, LIST}`, `{DealStageHistory, id}` |
| `archiveDeal`, `unarchiveDeal` | invalidate `{Deal, id}`, `{Deal, LIST}`, `{User, OWNED}` |

`store/api/settingsApi.ts` (new, new tag type `Setting` in `TAG_TYPES`): `listCurrencyOptions` and `getCurrencySettings` provide `{Setting, CURRENCY}`; `addCurrency`, `makeDefaultCurrency` and `turnOffCurrency` invalidate it.

Changes to existing slices:

- `pipelinesApi`: new `listStageOptions` provides `{Pipeline, OPTIONS}`. `createStage`, `updateStage` and `removeStage` also invalidate `{Pipeline, OPTIONS}` and `Deal`. `orderStages` does so on success **without** adding `{Pipeline, DEFAULT}`, so the settings list does not jump.
- Account update, archive and unarchive, and the same contact mutations, also invalidate `Deal` (names and labels).
- `tagsApi` update, merge and delete, `ownershipApi` (`AFTER_MOVE`) and a successful `convertLead` also invalidate `Deal`.

### 6.3 Navigation and pages

- `NAV_ITEMS`, after Contacts: "Deals", `/deals`, `Agreement01Icon`, tone `green`, `mobilePrimary: true`, `{ DEALS, view }`. Add `/deals` to `PAGE_META`.
- `app/(protected)/deals/page.tsx` and `deals/[id]/page.tsx`: `PermissionGate module="DEALS" action="view"` with `AccessDenied`.
- `SETTINGS_ITEMS`, after Deal stages: "Currencies", `/settings/currencies`, `Coins01Icon`, `{ SETTINGS, configure }`, with its `PAGE_META` entry and the same gate on `app/(protected)/settings/currencies/page.tsx`. By default only Super Admin has SETTINGS configure; others can be given it in Roles.

### 6.4 Deals page (`components/deals/`)

`DealsManagement`, `DealBoard`, `DealBoardColumn`, `DealBoardCard`, `DealTable`, `DealFilters`, `DealActionsMenu`, `DealStageMenu`, `DealFormSheet`, `LoseDealDialog`, `ArchiveDealDialog`; hooks `useDealBoard`, `useMoveDealStage`, `useUnarchiveDeal`; `lib/deals.ts` (reason and period labels), `lib/money.ts`.

**Money, one helper for every screen.** `formatMoney(amount, currency)` passes the decimal **string** to `Intl.NumberFormat("en-AE", { style: "currency", currency, currencyDisplay: "code", trailingZeroDisplay: "stripIfInteger" })`: `AED 1,000`, `USD 12,500.50`. Never `Number()` or `parseFloat`. If the TypeScript lib does not know `trailingZeroDisplay` or string input, extend the type in this file only; do not convert to a number. `components/common/MoneyValue.tsx` adds the period: `/m`, `/q`, `/y`, nothing for one-time. The suffix is `aria-hidden`, with "per month", "per quarter" or "per year" as `sr-only` text.

- Full-bleed `ListPageLayout` with the same toolbar as Leads: search, refresh, Filters, Columns (list only), layout toggle, solid **Add deal** button. **Board is the default layout.** URL keys: `q`, `stage`, `owner`, `company`, `tag`, `view`, `sort`, `page`, `size`, `layout`.
- **Board:** one `getDealBoard` query returns all columns, so a move is finished when a request that started after the save has come back. Column width, sideways snap on phones and quiet scrollbars as Leads. Header: coloured dot (the `stage-*` tokens, exported as `STAGE_DOT` from `StageBadge.tsx`; no new colours), name, count. "Show more" raises the limit for the whole board: 25, 50, 100, then "Showing the first 100 of N".
- **Card:** title (link), company, value (`AED 1,000/m`), expected close date (with an "Overdue" text and icon when past and the stage is open), assigned person, up to 2 tags, menu. In Lost, the reason replaces the date.
- **Drop rules:** Won never takes a drop and fades while dragging. Lost opens the reason dialog; cancelling puts the card back. Cards without `actions.move`, and the Archived view, cannot be dragged.
- **List columns:** Deal, Company, Contact, Stage (`StageBadge`), Value (`MoneyValue`, right-aligned, `tabular-nums`, not sortable), Expected close, Assigned to, Tags, Added, actions. Contact and Tags are hidden by default. Selecting rows allows Reassign.
- **Undo:** the toast says "<title> moved to Negotiation" with Undo for 8 seconds. Undo sends `If-Match` and moves the card back at once through its own observer.
- **Menu:** Edit, Change stage (current stages; Won is shown disabled), Reassign, Archive or Unarchive.

### 6.5 Add, edit, lose

- **Deal sheet** (`AccountFormSheet` pattern): Title*, Company* (`AccountSelect`), Contact (new `DealContactSelect`, a `Combobox` on `listContacts` with `accountIds`, disabled until a company is chosen), **Value, Currency and Billing period** on one row (Value alone on its own line on phones), Expected close date (`Input type="date"`). Under "More details": Tags, and Assigned to on Add for people with DEALS assign. Changing the company clears the contact. If the company is hidden, show "A company you can't see" and lock Company and Contact. After Add, open the new deal.
- **`DealValueFields`** (used by the deal sheet and the convert dialog): Value (decimal keypad, hint "Price for one period, for example one month"), Currency (`Select` of active codes with names, default preselected) and Billing period (`Select`: One-time, Monthly, Quarterly, Yearly; One-time preselected). A deal in a turned-off currency shows it as "EUR (turned off)"; once another is saved it can no longer be chosen. Until the options load, Currency and Save are disabled; if loading fails, show "Currencies could not be loaded" with Retry.
- **Lose dialog:** "Mark <title> as lost". Reason*, Note (required for Other). Also used for "Change reason". Text: "You can reopen it later by choosing another stage."

### 6.6 Deal page

- `BackButton`, then tabs **Overview** and **Activity** (`RecordHistory entity="DEALS"`), plus **Lead records** (`ConvertedLeadRecords entity="DEALS"`) when the deal came from a lead the reader can see. No empty tabs for later features.
- **Header** (one `ContentSurface`): title, large value (`AED 1,000/m`) or "No value yet", company and contact links, "Assigned to", expected close date, Edit, and a menu with Reassign and Archive. Below it the stage path.
- **Stage path:** current open stages as steps in order; a click moves the deal. Won is the last step, disabled, with "Set when the first payment is recorded". A "Mark as lost" button stands beside it. A lost deal shows its badge, reason, note and "Choose a stage to reopen this deal". Many stages scroll sideways inside the path, never the page.
- **Overview:** details (with Value, Currency and "Billing period: Monthly" in full) and tags on the left, **Stage history** on the right ("Negotiation, 4 days, moved by Sara"), newest first, with "Show more".
- `RecordHistory`: add the DEALS labels, noun and query, the reason and period labels ("Monthly"), the currency code, the amount as a grouped number without currency or suffix (they can change in the same entry), and "A contact you can't see" for a hidden contact.

### 6.7 Other screens

- **Company page:** a **Deals** tab (DEALS view) after Contacts: `AccountDealsTab`, copied from `AccountContactsTab`. Columns Deal, Stage, Value, Expected close, Assigned to. "Add deal" presets the company and is hidden when the company is archived.
- **Convert lead dialog:** a third section, "Deal", with a Checkbox "Create a deal", ticked by default. Shown only with DEALS view and create, and for someone else's lead also DEALS assign. Fields: Title (preset to the lead's company or name), `DealValueFields`, Expected close date. `toFieldKey` also accepts `newDeal.`. Unticked, the request is the same as today. The converted lead's header gains "View deal".
- **Settings > Currencies** (`components/settings/currencies/CurrenciesManagement`): a dense full-width list of active currencies, default first: code, name, a "Default" badge, and a menu with Make default and Turn off (Turn off is disabled on the default, with "Make another currency the default first"). A solid **Add currency** button opens a small dialog with a searchable `Combobox` over `available`, matching code and name ("USD", "US Dollar"). Turn off asks first: "Deals that use EUR keep it. It can't be chosen for other deals." A currency that was turned off is added back the same way. Loading, error and retry as on Deal stages.
- **Remove stage dialog:** the existing error area shows the new 409. Add: "A stage with deals in it cannot be removed."
- `UsersManagement`: DEALS assign also enables Move records. `lib/ownership.ts`: deal and deals. Tag usage, table and dialogs: a deals count.

### 6.8 States, phone, keyboard

- Loading: skeleton cards per column, or `Skeleton h-11` rows; the toolbar stays. Error with no data: `Alert` with Retry. Failed refresh: the "could not be refreshed" alert above the old data.
- Empty: "No deals yet." with Add deal; with filters, "No deals match these filters." with Clear filters; an empty column says "No deals". No pipeline (seed not run): "Deal stages are not set up yet."
- Dialogs use `useExitableDialog`, cannot close while saving and close when the page is hidden.
- Phone: cards drag after press and hold; the page still scrolls. Deal page stacks into one column. Nothing scrolls sideways except the board and the stage path.
- Keyboard: Change stage in the menu does everything dragging does; focus returns to the card's menu button. Announcements use names, never ids.

## 7. Tests

**Automated (pure unit specs only):**

- `deals/deal-stage.spec.ts`: every row of the table in 5.4, the reason and note rules, `closedAt` set and cleared.
- `deals/dto/deal-fields.dto.spec.ts`: amounts (`0`, `12500`, `12500.5`, refused: `-1`, `1,000`, `1.234`, 13 digits) and dates (`2027-02-30` refused).
- `conversion.service.spec.ts`: no `newDeal` never calls deals; with it, the deal uses the new company, contact and the lead's assignee; a retry creates none; refused without DEALS create; currency and period are passed on. Existing cases stay green.
- `settings/currencies.spec.ts`: `parseCurrencySetting` (valid; default not active, empty list, duplicates, unknown code, wrong shape refused), add, make default and turn off (default refused, no-ops), every supported code has 0 or 2 decimals, KWD is not supported, the seed value is valid.
- Deal currency rule: default filled in, an unchanged turned-off currency accepted, a newly chosen one refused, `12.50` refused for JPY.
- Audit specs: amount, period and date survive `diffFields`; a hidden contact gives no name. Ownership spec: deal labels.

**Manual test (developer):**

1. Run the seed twice. The sample deals appear once.
2. Leads: switch list and board, drag a card, Undo, mark unqualified and cancel. All as before.
3. Add a deal with only a title and company. It opens in the first stage with "No value yet".
4. Try 12,000 and -5 as value: refused on the field. 12500.5 shows as AED 12,500.50. 1000 with Monthly shows as AED 1,000/m; check Quarterly, Yearly and One-time, on the board, list, deal page and company page.
5. Drag it to Negotiation. It stays where dropped. Press Undo: it goes back.
6. Drag to Won: not accepted. In the menu and on the deal page Won is disabled.
7. Drag to Lost and cancel: the card returns. Drag again and choose Other without a note: refused. Save with a note.
8. Move the lost deal to Proposal: the reason is gone. Stage history and Activity show every step.
9. Open one deal in two windows. Move it in both, then press Undo in the first: "changed by someone else".
10. Change the deal's company: the contact is cleared and only that company's contacts can be chosen.
11. Convert a lead with a deal (USD, Yearly), and another without. Check the value, company, contact, assignee and "View deal". Submit twice quickly: one deal.
12. Open a lead converted earlier: unchanged.
13. As a sales user: only own deals, no Archive, no Assigned to. A deal whose company belongs to someone else shows "A company you can't see".
14. As a manager: the team's deals; reassign one and several. As service staff: no Deals in the menu, and the direct address shows "You don't have access".
15. Archive a company with a deal. The deal still opens, with an "Archived" label. The company cannot be chosen for a new deal.
16. Settings > Deal stages: removing a stage with a deal is refused, also if the deal is archived. An empty stage can be removed. Rename and reorder stages: the board follows.
17. Tag a deal, then merge and delete tags in Settings. Filter deals by stage, person, company and tag.
18. Company page: Deals tab, Add deal. Users: hand over a person's records, deals included.
19. Settings > Currencies shows AED (default) and USD. Add EUR: it can be chosen on a deal at once. Make USD the default: a new deal starts with USD and old deals are unchanged.
20. Turn off EUR: the deal that uses it still shows and saves with EUR, but a new deal cannot choose it. The default cannot be turned off. Run the seed again: your currencies stay as they are.
21. Change a deal's currency and period: Activity shows both in words. The Value column has no sorting. As a role without SETTINGS configure: no Currencies in Settings, and the direct address is refused, but the deal form still lists currencies.
22. Check the board, a deal page and Currencies on a phone, in dark theme, and with the keyboard only.

**Deferred to the combined test pass:** routes per role and scope, other-tenant ids, all database checks and triggers, move against remove-stage races, two admins changing currencies at once, two moves at once, conversion rollback, hand-over of many deals.

## 8. Work split

1. Done: the developer answered section 9 on 2026-12-16.
2. `db-schema`: models, two migrations, currency seed, dev seed, generate the client.
3. In parallel: `backend-api` (settings first, then deals, pipelines, conversion, ownership, tags, audit, specs) and `frontend-ui` (6.1 first three rows and a Leads check, then types, slices, pages, conversion dialog, company tab, Currencies page).
4. `test-writer`: not run (lean testing).
5. Typecheck, lint, build and unit tests; developer manual test; one `invariant-reviewer` pass (focus: 5.1, 5.2a to 5.5, 5.7, and the leads board after 6.1: it was reviewed with feature 12, but moving its code into shared hooks must be checked again); then `docs-keeper`, which also updates the docs named below.

## 9. Open questions

None. The developer answered on 2026-12-16:

| Question | Answer |
| --- | --- |
| Q1. Removing a stage that has deals | Refused; the deals must be moved first |
| Q2. Moving by hand | Every stage except Won, so Awaiting Payment is allowed. Feature 19 may revisit it |
| Q3. Lost reasons | The fixed list: Price too high, Chose another firm, No response, Not needed now, We don't offer this service, Other (with a note) |
| Q4. What the value means | The price of one period, as in the packages: "if its 1000 monthly then 1000/m". The deal stores its period |
| Q5. Currencies | AED (default) and USD, and the developer can add more without a code change |

### Assumptions (settled here)

- The value is optional, because it is often unknown before the quotation.
- "Create a deal" is ticked by default when converting. The new deal is assigned to the lead's assignee.
- New deals always start in the first stage.
- A company can have several open deals. There is no duplicate warning.
- The lead's tags are not copied to the deal (the same open point as for companies and contacts).
- Reassigning a company leaves its deals with their people.
- A new deal starts as One-time. Until packages arrive in 18, staff choose the period by hand.
- KWD, BHD, OMR and the other currencies with three or four decimals cannot be added, because amounts are stored with two decimals.
- A currency is turned off, never deleted.
- Expected close date uses the browser's date field, because a calendar would need a package that is not approved.

### Conflicts in the docs

| Docs say | This plan |
| --- | --- |
| architecture: a stage move updates `probability` on the deal; the forecast rule uses the stage's | No probability on the deal |
| architecture: a stage move notifies the owner or manager and refreshes the Dashboard | Left to 17 and 26 |
| architecture: conversion takes `createDeal?, deal?` | `newDeal`, matching the built `newAccount` and `newContact` |
| overview and the lifecycle model: conversion always creates a deal; build plan: an option | An option, ticked by default |
| architecture: the `deals` module owns the forecast | Built in 26 |
| tracker: the default currency is an open decision | Decided: AED, from the `CURRENCY` setting. docs-keeper closes that part of the item |
| db-schema: `Deal` has no billing period; `defaultFrequency`, `billingInterval` and `interval` have no shared enum name | `Deal.billingInterval` and the shared enum `BillingInterval`; add both to db-schema |
| overview: the currency is set in `/settings/company` | Its own page, `/settings/currencies`; the rest of `/settings/company` comes later. Add it to the route list |
| overview: multi-currency **conversion** is out of scope | Kept: several currencies, no conversion |
| ui-rules: money as `AED 1,299.00` | Whole amounts drop the zeros, as the developer wrote "1000/m": `AED 1,000/m`. docs-keeper updates the rule. Invoices can keep two decimals |
| code-standards: the tag type list has no `Setting` | Add it |
| db-schema lists only `lostReason` | An enum plus `lostNote`; add both, and `Lead.convertedDealId`, to db-schema |
| ui-rules: deal tabs Overview, Quotations, Billing, Services, Documents, Timeline | Only tabs that have content |
| ui-rules: a calendar for dates | Native date field; no calendar package is approved |
| ui-tokens: plan 13 confirms the board column colours | The `stage-*` tokens, as a dot; docs-keeper widens "only through `StageBadge`" to include `STAGE_DOT` |
