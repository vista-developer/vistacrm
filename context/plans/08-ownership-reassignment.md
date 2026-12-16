# 08 Ownership & Reassignment

Build-plan item: Phase 2, feature 08. Reassign endpoint (single/bulk), `OwnerSelect`, audit log writer (`audit` module) used by all later features, role change audit rows replacing the `[roles:<method>]` log lines.

**Status of this contract:** final. Developer answers, 2026-12-15: Q1 A, Q2 A, Q3 A, **Q4 B** (old and new values are kept), Q5 A. Sections 3 to 8 reflect them.

**Built against the shipped 06, 07 and 07a code.** Reused as is: `ownerScope` / `scopeUserIds` / `isInScope` / `hasPermission`, `describeError`, `fieldError`, `hasCode`, `EmptyBodyDto`, `Paginated<T>`, `ListPageLayout`, `ListToolbar`, `ListPagination`, `ContactActionsMenu`, `useExitableDialog`, `useDebouncedValue`, `usePermission`.

---

## 1. Goal

A manager or admin can give a company or contact to another person: one record from its row menu or page, or many by ticking rows and choosing **Reassign**. When a company moves, its contacts can move with it. From **Settings > Users** they can move everything one person owns, and the Deactivate dialog offers the same hand-over. Company and contact pages gain a **History** tab: who created, edited, archived or reassigned the record, and when. Every such change, and every role, user and team change, is written to a permanent audit log that nobody can edit.

## 2. Scope

**In:** `AuditLog` model and append-only protection; `audit` module (writer, per-record reader); `ownership` module (reassign, hand over, owned summary); `GET /users/assignee-options`; audit rows in the accounts, contacts, roles, users, teams and password-reset services; `OwnerSelect`, row selection, reassign and hand-over dialogs, History tab; one fix in `AccountsService.update` (5.8).

**Out:** company-wide audit viewer, export of it (27); notifications to the new owner (Q5, 17); leads, deals, tasks and their reassignment (10, 13, 15); "select all N results" across pages; undo; reason/comment field; bulk tag, archive, export; default owner or round-robin assignment (10); moving the Users and Teams lists to the dense list layout; audit retention or clean-up; audit rows for events before 08.

## 3. Prisma changes

```prisma
enum AuditEntity {
  ACCOUNT
  CONTACT
  USER
  TEAM
  ROLE
}

// Append-only: a database trigger rejects UPDATE, DELETE and TRUNCATE.
model AuditLog {
  id        String      @id @default(uuid()) @db.Uuid
  companyId String      @db.Uuid
  // Null when nobody was signed in (password reset request) or a system job did it.
  actorId   String?     @db.Uuid
  // "<entity>.<verb>", for example "account.reassigned". Listed in audit.types.ts.
  action    String
  entity    AuditEntity
  // No foreign key: roles and teams can be deleted and their history must remain.
  entityId  String      @db.Uuid
  before    Json?
  after     Json?
  createdAt DateTime    @default(now()) @db.Timestamptz(3)

  company Company @relation(fields: [companyId], references: [id], onDelete: Restrict)
  actor   User?   @relation("AuditActor", fields: [actorId], references: [id], onDelete: Restrict)

  @@index([companyId, entity, entityId, createdAt])
  @@index([companyId, createdAt])
  @@index([actorId])
}
```

Back-relations: `Company.auditLogs`, `User.auditActions`. No change to `Account` or `Contact`: `(companyId, ownerId)` is already indexed on both. No new `PermissionModule`, no role-matrix change (`ASSIGN` is already seeded: Admin at Company scope, Manager at Team scope; Sales and Service Staff have none).

**Migrations**, same split as 06 and 07:

1. `add_audit_log`: Prisma-generated.
2. `add_audit_log_constraints`: raw SQL.

```sql
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_action_format_check"
  CHECK ("action" ~ '^[a-z]+\.[a-z_]+$');

CREATE FUNCTION "audit_log_append_only"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'AuditLog is append-only';
END;
$$;

CREATE TRIGGER "AuditLog_no_change" BEFORE UPDATE OR DELETE ON "AuditLog"
  FOR EACH ROW EXECUTE FUNCTION "audit_log_append_only"();
CREATE TRIGGER "AuditLog_no_truncate" BEFORE TRUNCATE ON "AuditLog"
  FOR EACH STATEMENT EXECUTE FUNCTION "audit_log_append_only"();
```

- Apply as 07 did: `migrate diff` to produce the SQL, read it, then `migrate deploy`. Never `migrate reset` or `db push`. The generated SQL must contain no `DROP`; stop if it does. Afterwards the diff is empty.
- Risk to existing data: none. One new table; no existing row changes.
- The trigger stops the application and ordinary SQL. A database superuser can still disable it; that is accepted.

**Seed:** none. Seeded records have no history, and the tab says so.

## 4. API contract

Envelope `{ success, data }`. Ids are UUID v4. Messages say "company" for an Account.

### 4.1 Types (mirrored in `client/src/types/index.ts`)

```ts
// Values are PermissionModule values. 10 adds 'LEADS', 13 adds 'DEALS'.
type ReassignEntity = 'ACCOUNTS' | 'CONTACTS';

type SkipReason =
  | 'NOT_FOUND'      // missing, other tenant or outside the user's scope: never told apart
  | 'OWNER_CHANGED'  // someone moved it after the list was loaded
  | 'SAME_OWNER';    // the chosen person already owns it

type ReassignResult = {
  moved: number;
  contactsMoved: number;             // 0 unless withContacts
  skipped: { id: string; reason: SkipReason }[];
};

type HandOverResult = { moved: number; remaining: number };

type OwnedSummary = {
  items: { entity: ReassignEntity; count: number; canMove: boolean }[]; // archived included
  complete: boolean;                 // false when the user may own records the caller cannot see
};

type AssigneeOption = { id: string; name: string; roleName: string; invited: boolean };

// Values are display-ready raw values. `hidden`: the value names a company the reader cannot see
// (or that no longer exists); from/to are then null for that side.
type HistoryChange = {
  field: string;
  from: string | boolean | string[] | null;
  to: string | boolean | string[] | null;
  fromHidden?: true;
  toHidden?: true;
};

type HistoryItem = {
  id: string;
  action: 'CREATED' | 'UPDATED' | 'ARCHIVED' | 'UNARCHIVED' | 'REASSIGNED';
  at: string;
  actor: UserRef | null;
  changes: HistoryChange[];          // UPDATED only, else []
  fromOwner: UserRef | null;         // REASSIGNED only
  toOwner: UserRef | null;           // REASSIGNED only
  via: 'DIRECT' | 'COMPANY' | 'HANDOVER' | null;
};
```

`AccountSummary.actions` and `ContactSummary.actions` gain `reassign: boolean`: the user has `<module>.assign` and their scope for that module holds more than themselves. Allowed on archived records (5.2).

### 4.2 Constants (`common/constants.ts`)

`REASSIGN_MAX_RECORDS = 100` (the largest page size), `HANDOVER_BATCH_SIZE = 500`, `AUDIT_INSERT_CHUNK = 1000`, `BULK_TX_OPTIONS = { maxWait: 5_000, timeout: 20_000 }`.

### 4.3 Routes

| Method | Path | Access | Body / query | `data` |
| --- | --- | --- | --- | --- |
| POST | `/records/reassign` (200) | `@AuthenticatedOnly()` + service check `<entity>.assign` | `ReassignRecordsDto` | `ReassignResult` |
| POST | `/records/hand-over` (200) | `@AuthenticatedOnly()` + service check `<entity>.assign` | `HandOverDto` | `HandOverResult` |
| GET | `/records/owned-summary` | `@AuthenticatedOnly()`, filtered per module in the service | `OwnedSummaryDto` | `OwnedSummary` |
| GET | `/users/assignee-options` | `@AuthenticatedOnly()` + service check `<module>.assign` for every module asked | `AssigneeOptionsDto` | `Paginated<AssigneeOption>` |
| GET | `/accounts/:id/history` | `@RequirePermission(ACCOUNTS, 'view')` | `HistoryQueryDto` | `Paginated<HistoryItem>` |
| GET | `/contacts/:id/history` | `@RequirePermission(CONTACTS, 'view')` | `HistoryQueryDto` | `Paginated<HistoryItem>` |

`/records/*` cannot name one module in a decorator because the module is in the request, so it follows the `GET /users/owner-options` precedent. **The permission check is the first line of each service method, before any query**, and denies with the guard's 403 message. `assign` without `view` is impossible (03 enforces it), but check both.

### 4.4 DTOs

**`ReassignRecordsDto`**
- `entity`: `@IsIn(REASSIGN_ENTITIES)`
- `records`: `@IsArray @ArrayMinSize(1) @ArrayMaxSize(100) @ArrayUnique(r => r.id) @ValidateNested({ each: true }) @Type(() => ReassignRecordDto)`, each `{ id: @IsUUID('4'); ownerId: @IsUUID('4') }`. `ownerId` is the owner the user saw on screen.
- `newOwnerId`: `@IsUUID('4')`
- `withContacts?`: `@IsOptional @IsBoolean`, default false. 400 when true and `entity` is not `ACCOUNTS`.

**`HandOverDto`**: `entity` (`@IsIn`), `fromUserId`, `newOwnerId` (`@IsUUID('4')`). One entity and at most one batch per call.

**`OwnedSummaryDto`**: `ownerId` (`@IsUUID('4')`).

**`AssigneeOptionsDto`**: `modules` (`toList`, `@IsArray @ArrayMinSize(1) @IsIn(REASSIGN_ENTITIES, { each: true })`), `search?` (trimmed, max 120), `excludeId?` (`@IsUUID('4')`), `limit` (1 to 50, default 20).

**`HistoryQueryDto`**: `page` (default 1), `limit` (default 20, max 100). Newest first, ties by `id`.

### 4.5 Errors

| Case | Status | Message |
| --- | --- | --- |
| DTO validation, `withContacts` on contacts | 400 | field errors |
| No `assign` on the module, or `withContacts` without `CONTACTS.assign` | 403 | guard default |
| New owner missing, inactive, out of the user's scope, or their role cannot view and edit the module (contacts too when `withContacts`) | 400 | `newOwnerId`: "Choose an active person you can assign these to" (one message, so nothing leaks) |
| Hand-over to the same person | 400 | `newOwnerId`: "Choose someone else" |
| `fromUserId` unknown or outside the user's scope for the module | 404 | "User not found" |
| Nothing moved, every id `NOT_FOUND` | 404 | "Company not found" / "Contact not found" (plural when several) |
| Nothing moved, at least one `OWNER_CHANGED` | 409 | "Someone just changed the assignment. Reload and try again." |
| Nothing moved, the rest `SAME_OWNER` | 409 | "The selected records are already assigned to this person." |
| Some moved, some not | 200 | listed in `skipped` |
| History of a record not found or out of scope | 404 | as the detail route |
| Deadlock after one retry | 409 | "These records are being changed right now. Try again" |
| Anything else | 500 | "Failed to reassign records" / "Failed to load history" |

## 5. Service rules

### 5.1 Modules

```
server/src/audit/       audit.module.ts, audit.service.ts, audit.types.ts
server/src/ownership/   ownership.module.ts, ownership.controller.ts ('records'), ownership.service.ts, ownership.types.ts, dto/
```

`AuditModule` depends on nothing but Prisma and is imported by `auth`, `roles`, `users`, `accounts`, `contacts`, `ownership`. `OwnershipModule` imports `UsersModule` (which now exports `UsersService`), `AccountsModule` and `ContactsModule`. No cycles. `ownership` never touches the `Account`, `Contact` or `User` tables: each owning service exports these methods and `OwnershipService` holds them in a `Record<ReassignEntity, OwnedRecords>`, so a missing module fails typecheck.

```ts
type MovedRecord = { id: string; fromOwnerId: string };

interface OwnedRecords {
  /** Guarded bulk owner change. Writes the audit rows. Caller has checked `assign` and locked the new owner. */
  reassign(tx, user, records: { id: string; ownerId: string }[], newOwnerId: string, via: Via):
    Promise<{ moved: MovedRecord[]; skipped: { id: string; reason: SkipReason }[] }>;
  /** Up to `limit` ids owned by `ownerId`, archived included, in the user's scope. */
  ownedIds(tx, user, ownerId: string, limit: number): Promise<string[]>;
  countOwned(db, user, ownerId: string): Promise<number>;
}
```

`ContactsService` also exports `reassignWithAccounts(tx, user, accounts: MovedRecord[], newOwnerId): Promise<number>`.

### 5.2 Who may do what

- Reassigning needs `<module>.assign` and the record in the user's scope for that module. `edit` is not enough and not needed.
- **The new owner must be:** in the same tenant, active, inside the user's own scope for the module, and in a role with `view` and `edit` on it (Super Admin always qualifies). Invited people who have not set a password yet count as active and are labelled "Invited".
- **Losing sight.** Because the new owner is always in the actor's scope, the actor keeps seeing the record. The previous owner with Own scope stops seeing it at once: their next request returns 404 and the existing "not found" screen shows. If the actor's own access shrinks mid-request, scope is in the `WHERE` of the write, so the record is skipped as `NOT_FOUND`. Reassign responses carry counts and ids only, never record data.
- **Archived records can be reassigned.** Otherwise a leaver's archived records would come back under an inactive owner when unarchived. Every other edit on them stays blocked.
- Owner stays absent from create and edit DTOs. `/records/*` is the only way to change `ownerId`.

### 5.3 Locking the new owner

`UsersService.lockAssignee(tx, user, newOwnerId, modules)`:
1. Scope check for every module with `isInScope` (no query).
2. `RolesService.roleIdsAllowing(companyId, modules, ['view', 'edit'])` returns the qualifying role ids (Super Admin included), so `users` never reads role tables.
3. `SELECT "id" FROM "User" WHERE "id" = … AND "companyId" = … AND "isActive" AND "companyRoleId" IN (…) FOR SHARE`.

`FOR SHARE` conflicts with the update in `deactivate`, so nobody receives records at the moment they are deactivated. `assigneeOptions` uses the same three conditions, intersecting the scopes of all requested modules, so the list never offers someone the server would refuse. Sorted by name; the current owner is excluded by `excludeId` for a single record.

### 5.4 The write

All in one `$transaction(…, BULK_TX_OPTIONS)`: lock the new owner, move the records, move contacts if asked, insert audit rows.

- Move with **one** `updateManyAndReturn`:
  `where: { companyId, ...ownerScope(user, module), OR: records.map(({ id, ownerId }) => ({ id, ownerId })) }`, `data: { ownerId: newOwnerId, updatedAt: new Date() }`, `select: { id: true }`.
  Drop records whose `ownerId` already equals `newOwnerId` beforehand. Use scalar filters only, so the guard is re-checked on the row being written. The previous owner of each returned id is the guarded `ownerId`, which makes the audit row exact.
- Ids not returned are classified with one scoped read (the `SkipReason` values in 4.1). Put this in a pure function.
- The number of statements is fixed, about 6, whatever the number of records. That keeps a 100-record move on a remote database well inside the timeout. Never loop per record.
- On a deadlock (`P2034`, or Postgres `40P01` through the adapter) retry the whole transaction once, then 409.
- **Partial results:** records that changed in the meantime are skipped and the rest move. Within one transaction, moved records and their audit rows always commit together.

### 5.5 Contacts of a moved company (Q1)

With `withContacts`, for each company **actually moved**, in the same transaction:
- one `updateManyAndReturn` on `{ companyId, ...ownerScope(user, CONTACTS), OR: moved.map(({ id, fromOwnerId }) => ({ accountId: id, ownerId: fromOwnerId })) }`;
- so only contacts owned by the company's **previous owner** move, archived ones included. Contacts owned by anyone else stay. Contacts outside the actor's CONTACTS scope stay and are not reported;
- audit rows are `contact.reassigned` with `via: 'COMPANY'`.

Companies are written before contacts, the order 07 uses. The company update conflicts with `lockForLink`, so a contact being added at that moment either gets the new owner or is moved along. Roles (primary, billing) do not change. **Child companies never move with their parent.**

### 5.6 Hand-over

Each call moves at most `HANDOVER_BATCH_SIZE` records of one entity in one transaction and returns how many remain; the client repeats until `remaining` is 0. Stopping half-way loses nothing: what moved stays moved, and running it again continues. `via: 'HANDOVER'`. `fromUserId` may be active or inactive. No USERS permission is required, because this only does what filtering by owner and reassigning page by page already allows. `withContacts` is not used: the person's contacts are moved by their own pass.

`ownedSummary`: one entry per entity the caller can view with `ownerId` in scope; `canMove` = `assign`. Anything else is left out and sets `complete: false`.

**Deactivation (Q2).** `UsersService.deactivate` is unchanged and never blocks on owned records. The dialog deactivates first, then runs the hand-over: deactivation can be refused (the person manages a team), and afterwards they cannot add new records mid-way.

### 5.7 Audit log

**Writer:** `AuditService.record(tx, actor: { companyId: string; id: string | null }, entries: AuditEntry[])`. It takes the caller's `tx`, so the change and its row commit or fail together, and inserts in chunks with `createMany`. There is no update or delete method. `AuditEntry` is a discriminated union on `action`, and `entity` is derived from it, so the compiler rejects an unplanned payload.

| Action | before | after |
| --- | --- | --- |
| `account.created`, `contact.created` | | `{ ownerId }` |
| `account.updated`, `contact.updated`, `user.updated` | `{ <field>: old value }`, changed fields only | the same keys, new values |
| `account.archived` / `unarchived`, `contact.archived` / `unarchived` | roles cleared by archiving a contact, if any | the same keys |
| `account.reassigned`, `contact.reassigned` | `{ ownerId }` | `{ ownerId, via }` |
| `role.created` | | `{ name, permissions }` (full matrix) |
| `role.updated` | changed parts only: `{ name?, description?, permissions? }` | the same keys |
| `role.deleted` | `{ name, code, permissions }` | |
| `role.made_default` | `{ roleId }` (previous default) | `{ roleId }` |
| `user.created` | | `{ companyRoleId, teamId, reportingManagerId }` |
| `user.assignment_changed` | changed ids only | the same keys |
| `user.deactivated` / `reactivated` | | |
| `user.password_reset_requested` (actor null), `user.password_reset_completed` (actor = that user) | | |
| `team.created`, `team.updated` | changed `{ name?, managerId? }` | the same keys |
| `team.members_changed` | | `{ added: ids, removed: ids }` |
| `team.deleted` | `{ name, managerId, memberIds }` | |

- **Old and new values are kept for every edited field (Q4 B)**, personal details included. The developer chose this knowing the log cannot be corrected or deleted. Rules:
  - Only fields whose stored value really changed, compared after normalization. A field sent with the same value is not a change; nothing changed means no row.
  - Use the DTO field names. Never record derived columns (`normalized*`, `updatedAt`). `tags` is a sorted array of tag names (tags can be renamed or deleted later). `parentAccountId` and `accountId` are stored as ids. `isPrimary` / `isBillingContact` are booleans.
  - `user.updated` covers `name` and `email`. An explicit allow-list of fields per entity decides what may enter a payload, so a new column never leaks in by default. **Passwords, hashes, tokens and links never appear in any form.**
  - Values go to the `AuditLog` table only. **Application logs still carry field names and ids, never values**, also when an audit insert fails.
  - **`before` must be the value the write really replaced.** Read the old row and its tags with the row locked (`SELECT … FOR UPDATE`) inside the transaction, before the guarded write. In `ContactsService.update` take this lock **after** `lockForLink`, so companies are always locked before contacts (the order 5.5 uses) and the two flows cannot deadlock. Keep every existing guard.
- No row when nothing changed (role saved as it was, default already set, edit with no fields).
- Replacing a primary contact writes a second `contact.updated` row with `isPrimary` true to false on the demoted contact. Clearing the roles on archive or on a company change is recorded the same way (for archive, in the payload of `contact.archived`).
- `user.password_reset_requested` is written only when a link is really issued, inside that transaction, so the cooldown and throttling also limit these rows and the response still reveals nothing.
- **Roles:** rows are written inside the transactions, and the `[roles:<method>]` success log lines are removed. `remove` moves into a `$transaction`. `update` locks the role row (`SELECT … FOR UPDATE`) before reading the old matrix, so `before` cannot be stale.
- Other modules keep their id-only log lines. Error logs keep using `describeError`. New lines: `[ownership:reassign] actor=<id> entity=<e> to=<id> moved=<n> contacts=<n> skipped=<n>` and `[ownership:handOver] actor=<id> entity=<e> from=<id> to=<id> moved=<n> remaining=<n>`.

**Reader:** `AuditService.history(user, entity, entityId, page, limit)`. The accounts and contacts services first load the record in scope (404 otherwise), then call it. It always filters `companyId`, returns only the record actions above, and resolves user ids to names at read time. `parentAccountId` / `accountId` values are resolved to company names **through `AccountsService` within the reader's own ACCOUNTS scope**; one they cannot see comes back as `hidden` with no name and no id. Resolve all ids of a page in one query. Unknown keys in a payload are dropped, never passed through.

**Who sees it (Q3):** anyone who can open the record. Role, user, team and password rows have no screen until 27.

### 5.8 Fix needed in existing code

`AccountsService.update` assumes that a guarded write hitting 0 rows means "archived". Now the owner can also change between read and write. Re-read in scope as `ContactsService.update` does: gone gives 404, archived gives the current message, otherwise "This company was just changed by someone else. Reload and try again".

### 5.9 Invariants that apply (architecture.md)

- "Controllers contain no Prisma calls and no business logic."
- "Every service method that touches owned records takes the current user and applies company + permission scope — never return unscoped data and rely on the frontend to filter."
- "`PrismaService` is the only way modules touch the database."
- "Every `POST`/`PATCH`/`DELETE` has a `class-validator` DTO."
- "A record has exactly one owner; ownership changes go through the reassign flow and write `AuditLog`."
- "`DealStageHistory` and `AuditLog` are append-only — no update or delete paths."
- "Records are archived (`archivedAt`) rather than hard-deleted unless the entity explicitly allows deletion; archived records are excluded from lists and reports by default."
- "Modules communicate through domain events or provider interfaces; no module imports another module's repository or reaches into its tables."
- "Every RTK Query mutation defines correct `invalidatesTags`."
- "UI uses only installed shadcn components; `components/ui/*` files are never edited unless the developer explicitly asks."

**Events:** none. Nothing listens yet; 17 adds `record.reassigned`, emitted after commit (Q5).

## 6. Frontend contract

Paths are `client/src/...`. No shadcn component needs installing.

### 6.1 RTK Query

| File | Endpoint | Tags |
| --- | --- | --- |
| `ownershipApi.ts` (new) | `reassignRecords` | invalidates `Account`, `Contact` (whole types: options, duplicates and relations depend on owner too), `{User, OWNED}` |
| | `handOverRecords` | same |
| | `getOwnedSummary` | provides `{User, OWNED}` |
| `usersApi.ts` | `listAssigneeOptions` | provides `{User, OWNER_OPTIONS}` |
| `accountsApi.ts` | `getAccountHistory` | provides `{Account, id}` |
| `contactsApi.ts` | `getContactHistory` | provides `{Contact, id}`, `{Contact, RELATIONS}` |

`{User, OWNER_OPTIONS}` must also be invalidated by the role mutations, because a role change alters who can own records. Query the summary with `refetchOnMountOrArgChange`, since accounts and contacts created elsewhere do not touch its tag.

### 6.2 Shared pieces

- **`components/common/OwnerSelect`**: single-choice picker built like `UserCombobox`, server search through `listAssigneeOptions`. Props `id`, `modules`, `excludeId?`, `value`, `onChange`, `disabled`, `invalid`, `describedBy`. Each option shows the name, with the role and "Invited" in `text-xs text-muted-foreground`. Empty text "No one else you can assign to". Separate from `OwnerFilterSelect`.
- **`hooks/useRowSelection(rows, resetKey)`**: selected ids for the current page. `selected` is always intersected with `rows`, so a row that disappears in a refetch is dropped. Clears when `resetKey` (the list's query params) changes, using the render-time comparison the lists already use, and **in an effect cleanup, so coming back to a kept-mounted page starts with nothing ticked**.
- **`components/common/SelectionBar`**: "3 selected" (`role="status"`, `tabular-nums`), solid primary **Reassign** button (`UserSwitchIcon`), `ghost` **Clear**. It **replaces the `ListToolbar` row** at the same height while rows are ticked, so rows do not jump under the pointer. The filter panel or chips below stay.
- **`ListPageLayout`** gains `stickyToolbar?: boolean`: below `md` the toolbar slot becomes `sticky top-14 z-10 bg-card`, so on a phone the bar stays reachable while scrolling. Default off; other pages are unchanged.
- **`components/ownership/ReassignDialog`**: shadcn `Dialog`, driven by `useExitableDialog`, form keyed by `session`. Its value is a **snapshot** `{ entity, records: { id, name, ownerId, ownerName }[] }` taken on opening, so a background refetch cannot change what is confirmed.
  - Title "Reassign Acme Trading" or "Reassign 12 companies". Text: "Currently assigned to Sara Khan." or "Currently assigned to 3 people.", then "People who only see their own records will lose access to these."
  - Field "Assign to" (`OwnerSelect`; `excludeId` only when all records share one owner).
  - Companies only, with `CONTACTS.assign`: checkbox "Also reassign their contacts", ticked by default, with "Contacts assigned to someone else stay with them."
  - Buttons Cancel and "Reassign" / "Reassign 12 companies"; disabled and "Reassigning…" while saving; not dismissible while saving.
  - Done: toast "Acme Trading moved to Omar Ali. 4 contacts moved too." Partly done: warning toast "10 companies moved to Omar Ali. 2 were not moved because they were changed by someone else." Both close the dialog and clear the selection. 400 shows on the field with `role="alert"`; 403, 409 and 500 show in an `Alert` in the dialog and keep it open.
- **`components/ownership/HandOverDialog`** and **`hooks/useHandOver`**: "Move records of Sara Khan". Loads the summary ("42 companies and 96 contacts, archived ones included"), then `OwnerSelect` for the entities with `canMove` and count above 0. The hook runs entity by entity and batch by batch, and shows "Moved 500 of 1,240" in a `role="status"` line. It stops on an error (message plus **Continue**), on a batch that moves nothing, and when the page is hidden (a ref set in the effect cleanup). `complete: false` adds "They may also own records you can't see." Nothing to move: "Sara Khan doesn't own any records." with only Close.
- **`components/common/RecordHistory`**: list of entries, no table and no cards: sentence on the left, time on the right (relative, full date in `title`), `border-border/60` dividers. Wording: "Omar Ali changed the assignment from Sara Khan to Ali Noor", with "together with its company" or "when Sara Khan's records were moved"; "Omar Ali edited Phone and Tags" (field labels from one map per entity), and under it one line per field: label, old value, arrow, new value (`text-sm text-muted-foreground`, new value in normal text). Old and new are also told apart for screen readers ("from … to …"). Empty is "Empty", booleans "Yes" / "No", tags a comma list, status, industry, size and country their labels, phones formatted as on the record page, a hidden company "A company you can't see". More than 4 fields: show 4 and a "Show all" button. Long values wrap and never widen the page; "created", "archived", "unarchived". Inactive people get "(inactive)"; a null actor is "System". Empty: "No changes recorded yet. Changes made before History was added are not shown." Skeleton, error with Retry, and `ListPagination` with local page state.

### 6.3 Companies and Contacts

- **Lists:** a first checkbox column when any row has `actions.reassign` (no second permission rule in the client). The header box ticks the whole page: "Select all companies on this page". Row label "Select Acme Trading". Ticked rows get `bg-muted/60` and `aria-selected`. The column is fixed (not in Columns), `w-10`, with `TABLE_EDGE_START` moving to it. The installed `Checkbox` already has a 40px wide touch area. It shows in the Archived view too.
- **Row menu and detail page:** "Reassign" when `actions.reassign`, after Edit. Archived notice becomes "It is hidden from lists. You can still reassign it. Unarchive it to edit other details." when `actions.reassign`.
- **Detail pages:** **History** tab, last, mounted only while open. The company's Contacts tab gets "Reassign" in its row menu through `ContactActionsMenu`; no checkboxes there.
- After a move, the list keeps its filters. With an owner filter on the old owner the rows leave the list, and the existing past-the-end paging handles an emptied page.

### 6.4 Settings > Users

- Row menu: **Move records** when the caller has `assign` on any reassign entity, for active and inactive users alike.
- `UserStatusDialog` in deactivate mode loads the summary. If the person owns records: "Sara Khan owns 42 companies and 96 contacts." plus the optional field "Assign to" with "Leave empty to keep them with Sara Khan. You can move them later from this list." The button reads "Deactivate and move records" once someone is chosen. Deactivation runs first; if the move then fails, the dialog says "Sara Khan is deactivated, but 342 records still need to move" with **Continue** and **Close**. If the summary fails to load, deactivating still works, with a note. Check that the combobox popup works inside `AlertDialog`; if not, use `Dialog`.
- `UsersManagement` closes its dialog in an effect cleanup, as the other lists do.

### 6.5 Mobile

Tables keep scrolling sideways with the checkbox first. `SelectionBar` fits one row at 360px. The dialog is full-width with stacked buttons, as the installed `Dialog` does.

## 7. Tests

Lean rule: no automated feature tests now.

**Cheap pure unit specs:** skip classification and the 404/409 choice (5.4); role change diff (changed modules only, none when equal); field diff for companies and contacts (unchanged, null, tags order, allow-list); the mapping of every `AuditAction` to an entity.

**Manual test (developer).** Use Admin, a Manager with two reps in their team, and one rep outside it.
1. As Admin, reassign a company from its row menu with "Also reassign their contacts" ticked. The company and the contacts of the old owner move; a contact owned by someone else does not.
2. Open its **History** tab: the change is there with both names. Edit the phone: "edited Phone" appears with the old and the new number. Change the tags, the country and the parent company too: each shows old and new. Check the moved contact's History too.
3. Sign in as the old owner: the company is gone from the list and its link says "Company not found".
4. Tick five companies. The bar replaces the toolbar and nothing jumps. Change the page, a filter or the sort: the ticks clear. Tick two, open a company, go Back: nothing is ticked and no dialog is open.
5. Move five companies at once, then five contacts from the Contacts list.
6. In two browser windows, open the same company's Reassign dialog. Save one, then the other: the second says someone just changed the assignment.
7. In one window tick three companies and open the dialog; in the other, move one of them. Confirm the first: two move and the message says one did not.
8. As Manager, only people in your team are offered. As Sales, there are no checkboxes, no "Reassign" and no "Move records", but the History tab is there.
9. Archive a company, open the Archived view and change its owner. Editing it is still blocked.
10. Users > Move records for a rep: the counts match, everything moves, archived records included.
11. Deactivate a rep who owns records, once with a new owner and once without. Then try someone who manages a team: it is refused and none of their records moved.
12. An inactive person, and Service Staff, are never offered as new owner. An invited person is, marked "Invited".
13. Change a role's permissions, a user's team and a team's manager. In Prisma Studio the `AuditLog` table has one row each; saving a role unchanged adds none. Editing or deleting a row there fails.
14. Request and complete a password reset: two rows, no link or token in them.
15. Check lists, dialogs and History in both themes and on a phone.

**Deferred to the combined test pass:**
- `/records/*`, `/users/assignee-options` and both history routes per built-in role and per scope (Own, Team, Company), including 403 before any query;
- out-of-scope and other-tenant ids are skipped as `NOT_FOUND`, and all-hidden gives 404; nothing in a response or message tells the two apart;
- new owner inactive, out of scope, without edit, other tenant; contacts rule when the ACCOUNTS and CONTACTS scopes differ;
- races: two reassigns, reassign against deactivate, against contact create and company change, against archive; deadlock retry;
- `withContacts`: other owners, archived contacts, contacts outside scope, child companies untouched;
- hand-over over more than one batch, and resuming after a failure;
- an audit failure rolls back the change; UPDATE, DELETE and TRUNCATE on `AuditLog` are rejected; no password, hash, token or link in any payload; `before` is right when two edits overlap; a hidden company's name never reaches History;
- `AccountsService.update` losing scope between read and write gives 404;
- `test/helpers/db.ts` must be updated: its clean-up deletes users and companies, which existing Account, Contact and Tag rows already block and `AuditLog` (restricting keys plus the trigger) now blocks as well.

## 8. Work split

1. The developer answers section 9. Update sections 3 to 7 if an answer differs.
2. `db-schema`: model, enum, two migrations, generate the client.
3. In parallel, because sections 3 to 6 are then complete:
   - `backend-api`: `audit` module; `RolesService.roleIdsAllowing`, `UsersService.lockAssignee` and `assigneeOptions`; the methods in 5.1 on accounts and contacts; `ownership` module; audit rows everywhere in 5.7; the fix in 5.8; history routes; unit specs.
   - `frontend-ui`: types and APIs, then 6.2, then 6.3, then 6.4.
4. `test-writer`: not run.
5. Orchestrator checks, developer manual test, one `invariant-reviewer` pass (focus: 4.3 permission checks, 5.2 to 5.5, no secrets in payloads, no values in application logs and no hidden company names in History, 5.7), plus the 07a filter code, which had no reviewer pass of its own, then `docs-keeper`: build-plan, progress-tracker, ui-registry; `ownership/` in the architecture tree and the code-standards module list; the updated reassign contract in architecture.md; `AuditLog` (nullable actor, payload rule, trigger) in db-schema.md.

**What later modules must plug into (not built now)**
- **10 Leads, 13 Deals:** implement `OwnedRecords`, add one `ReassignEntity` value and the registry entry. Reassign, bulk, hand-over, the deactivate dialog and the picker then work without changes. Add an `AuditEntity` value (migration) and actions. 10's default lead owner must pass `lockAssignee`. 13 decides whether open deals follow a moved company; `withContacts` is the pattern.
- **11 Conversion:** writes its audit rows through `record(tx, …)` in its own transaction.
- **15 Tasks:** use `assigneeId`, not `ownerId`. `OwnedRecords` hides the column name, so open tasks can join the hand-over; 15 decides about done tasks.
- **14 Timeline:** activities and History stay separate sources; 14 may show both in one tab.
- **17 Reminders:** emits and listens to `record.reassigned` for the in-app notice; pending reminders must resolve the owner at send time, not when planned.
- **21, 24 Engagements and client services:** own `ownerId` / `assigneeId`; same interface.
- **27 Audit viewer:** reads the same table. Needs a permission module (open decision from plan 01).
- **Every later write** to a core record adds an audit row in its own transaction.

## 9. Questions (answered 2026-12-15: 1A, 2A, 3A, 4B, 5A)

**Q1. When a company gets a new owner, what happens to its contacts?**
A contact can be seen only by people in scope for the contact itself, so contacts left behind would be invisible to a rep who takes over the company.
- **A (recommended).** A box "Also move their contacts", ticked by default. It moves the contacts that belonged to the company's old owner, archived ones too. Contacts owned by someone else stay with that person.
- **B.** Always move every contact of the company, whoever owns them. Simpler, but it takes people away from colleagues who work with them.
- **C.** Never move contacts. Someone has to move them separately.

In every option, child companies keep their own owner.

**Q2. When you deactivate someone who still owns companies and contacts, what should happen?**
- **A (recommended).** The dialog says how much they own and lets you pick who takes over. You may skip it and move the records later.
- **B.** Deactivating is refused until everything has been moved. Nothing is ever left with a leaver, but you cannot block someone's access quickly in an urgent case.
- **C.** Leave it as today and only offer "Move records" separately. Easy to forget.

**Q3. Who can see a record's History tab?**
It shows who created, edited, archived or reassigned the record, and when. That includes names of colleagues outside the viewer's team.
- **A (recommended).** Anyone who can open the record. It answers "who changed this?" without asking a manager.
- **B.** Only people who can change owners (managers and admins).
- **C.** Record everything now, but show nothing until the full audit screen in feature 27.

**Q4. Should History keep the old and new values, or only which field was changed?**
This cannot be added later for changes already made, because the old values will be gone.
- **A (recommended).** Only the field name for company and contact details, such as "Omar edited Phone". Owner changes and role and team changes keep the full before and after.
- **B.** Keep old and new values for everything. You could look up a previous phone or tax number, but customers' personal details would then sit in a log that, by design, can never be corrected or deleted.

**Q5. Should the new owner be told that records were given to them?**
The design documents mention a notification, but in-app notifications only arrive with feature 17.
- **A (recommended).** Not yet. The records simply appear in their list, and feature 17 adds the notice.
- **B.** Send a short email now ("5 companies were assigned to you"), one per action. A little more work, replaced or joined by the in-app notice later.

### Assumptions (settled here, no answer needed)

- Only people with the **Assign** permission can change owners: by default Super Admin and Admin for everyone, Managers within their team. Sales and Service Staff cannot. The Super Admin can change this per role.
- Managers can hand records only to people in their own team or reporting line. Moving something to another team is done by an Admin. This is the documented rule and is not loosened.
- The new owner must be active and allowed to view **and edit** such records. With today's roles, Service Staff cannot own companies or contacts.
- An invited person who has not signed in yet can already receive records.
- Archived records can change owner but stay read-only otherwise.
- In a bulk move, records that someone else just changed are left alone and reported; the rest move.
- Ticking works on the page you see, at most 100 rows. For larger moves use "Move records" on the user.
- A move is not undone by a button, and reactivating someone does not bring their records back. Move them again instead.
- No reason or comment is asked for. History starts when 08 goes live.
- If the history entry cannot be saved, the change itself is not saved.

### Conflicts between docs (resolved as shown)

| Conflict | Resolution |
| --- | --- |
| architecture.md ends the reassign flow with "notification to new owner"; build-plan.md 08 lists none, and the engine is 17 | No notification in 08 (Q5 A) |
| architecture.md: `{ entity, ids[], newOwnerId }` | `records: [{ id, ownerId }]`, so an owner change made meanwhile is noticed instead of overwritten; plus `withContacts` |
| architecture.md has one `/records/reassign`, but also wants `@RequirePermission(module, action)` on every module route | `@AuthenticatedOnly()` plus the check first in the service, as `GET /users/owner-options` |
| No `ownership` module in the architecture tree or the code-standards list | Added; docs-keeper updates both |
| db-schema.md lists `AuditLog.actorId` as if always set | Nullable, for password reset requests and later scheduled jobs |
| db-schema.md has `before` / `after` JSON; plans 06 and 07 forbid logging personal values | Application logs stay free of values; the `AuditLog` table keeps them (Q4 B) |
| Plan 06 Q14 expected a generic `DataTable` when bulk actions arrive | Not extracted. Both tables share `useRowSelection` and `SelectionBar`; a generic table is worth it only if Leads needs a third copy |
| ui-rules.md detail tabs are Overview, Timeline, Tasks, Files | History is an extra last tab |

No new package is needed.
