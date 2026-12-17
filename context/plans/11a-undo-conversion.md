# 11a Undo conversion

Addition to feature 11. Developer decisions, 2026-12-17: Admin and Super Admin can undo a conversion made by mistake; what the conversion created is **permanently deleted**, not archived. A won or lost deal blocks the undo: section 10 overrides the rest.

## 1. Goal

On a converted lead, an Admin or Super Admin opens the lead's menu and chooses **Undo conversion**. A dialog lists the company, contact and deal this conversion created, ticked to delete; any can be unticked to keep it. Records that existed before are shown as staying and are never changed. Afterwards the lead is Qualified again with its notes and files, and can be converted again with the same email and website. It also works for leads converted before deals existed.

## 2. Scope

**In:** who-created-what on the lead, a backfill for old conversions, a preview route, the undo route, safe deletion of the three records, the deal stage history exception, audit and History, the dialog on the lead page.

**Out:** deleting records anywhere else, undoing from the list or board, bulk undo, restoring deleted records, undoing an undo, any change to email and website uniqueness (archived records keep theirs, as in 06 and 07).

## 3. Prisma changes

`Lead` gains two columns. They are false unless the current conversion created the record.

```prisma
conversionCreatedAccount Boolean @default(false)
conversionCreatedContact Boolean @default(false)
```

No flag is needed for the deal: `convertedDealId` is only ever set to a deal created in that conversion.

One migration, `add_undo_conversion`, with raw SQL in this order. No enum, index or foreign key changes; every foreign key stays `RESTRICT` (`EntityTag` already cascades). No seed change.

**a. Columns and CHECK.** Add the columns, then replace `Lead_conversion_targets`: both branches stay as they are, and the not-converted branch also requires `NOT "conversionCreatedAccount" AND NOT "conversionCreatedContact"`.

**b. Backfill.** Proof used: `AuditLog` rows can never be updated (trigger), so a row's `xmin` is the id of the transaction that inserted it. `createWithin` and `completeConversion` write their audit rows with the same `tx`, so `account.created` and `lead.converted` from one conversion have the same `xmin`. A company created by hand and then picked has a different one. Time alone is not proof: someone can create a company seconds before converting.

A dump and restore can give many rows one `xmin`, so a match also needs: at most 4 audit rows with that `xmin` (the most a conversion writes), the same actor, the same record id, and at most 30 seconds between the rows (the transaction limit is 20).

```sql
WITH conv AS (
  SELECT DISTINCT ON (c."entityId") c."entityId" AS lead_id, c."companyId", c."actorId",
         c."createdAt", c."after", c.xmin::text AS tx
  FROM "AuditLog" c WHERE c."action" = 'lead.converted'
  ORDER BY c."entityId", c."createdAt" DESC
), own AS (
  SELECT conv.* FROM conv
  WHERE (SELECT count(*) FROM "AuditLog" x WHERE x.xmin::text = conv.tx) <= 4
)
UPDATE "Lead" l SET
  "conversionCreatedAccount" = coalesce(own."after"->>'accountId' = l."convertedAccountId"::text, false) AND EXISTS (
    SELECT 1 FROM "AuditLog" a WHERE a."action" = 'account.created'
      AND a."entityId" = l."convertedAccountId" AND a."companyId" = l."companyId"
      AND a."actorId" = own."actorId" AND a.xmin::text = own.tx
      AND a."createdAt" BETWEEN own."createdAt" - interval '30 seconds' AND own."createdAt" + interval '1 second'),
  "conversionCreatedContact" = coalesce(own."after"->>'contactId' = l."convertedContactId"::text, false) AND EXISTS (
    /* the same with 'contact.created' and convertedContactId */)
FROM own
WHERE l."id" = own.lead_id AND l."companyId" = own."companyId" AND l."status" = 'CONVERTED';
```

Anything not proven stays false and is treated as existing: never deleted. A conversion saved by old server code after the migration is also false, which is safe.

**c. Deal stage history.** The trigger refuses every DELETE and the foreign key to `Deal` is `RESTRICT`, so a deal cannot be deleted today.

| Option | Verdict |
| --- | --- |
| Transaction-local setting naming one deal, read by the trigger | **Chosen.** Works only for code that names that deal; the foreign key stays `RESTRICT` |
| `ON DELETE CASCADE`, trigger allows it when the deal is gone | Any deletion of a deal, from anywhere, would silently take its history |
| Disable the trigger during the delete | Needs table ownership and a table lock, and opens the table for every row |

```sql
CREATE OR REPLACE FUNCTION "deal_stage_history_append_only"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  -- Nested on purpose: OLD does not exist for TRUNCATE.
  IF TG_OP = 'DELETE' THEN
    IF current_setting('vista.deleting_deal_id', true) = OLD."dealId"::text THEN
      RETURN OLD;
    END IF;
  END IF;
  RAISE EXCEPTION 'DealStageHistory is append-only';
END;
$$;
```

- `DealsService.deleteForUndo` is the only code that sets it, with `SELECT set_config('vista.deleting_deal_id', <id>, true)`, and sets it back to `''` right after deleting the rows.
- **No leak to pooled connections:** the third argument `true` makes it transaction-local, so Postgres drops it at commit or rollback, before the connection can be reused. An interactive transaction keeps one connection, also behind a transaction pooler. Afterwards the value reads as null or `''`, which equals no deal id. Never use `SET` or `set_config(…, false)`.
- UPDATE, TRUNCATE, and DELETE for any other deal are still refused. The `AuditLog` triggers do not change.

## 4. API contract

Both routes are in `conversion.controller.ts`, with `@RequirePermission('LEADS', 'configure')` and a v4 UUID id. The service also requires LEADS view and the lead in scope. The seed gives `LEADS.configure` only to Admin (Manager, Sales and Service Staff do not have it); Super Admin bypasses. A Super Admin can also grant it to a custom role in Roles.

```ts
type UndoKind = 'ACCOUNT' | 'CONTACT' | 'DEAL';
type UndoReason =
  | 'NOT_CREATED'    // existed before, or not proven
  | 'HIDDEN'         // no view permission or out of scope
  | 'NO_PERMISSION'  // no Delete on that module
  | 'WON'            // deal
  | 'CLIENT'         // company status is not PROSPECT
  | 'OTHER_CONTACTS' | 'OTHER_DEALS' | 'OTHER_LEADS' | 'OTHER_COMPANIES'
  | 'OTHER_RECORDS'; // notes or files that did not come from this lead; later quotations, payments, tasks

type UndoItem = {
  kind: UndoKind;
  id: string | null;     // null when hidden
  name: string | null;   // null when hidden
  canDelete: boolean;    // ignoring `needs`
  reasons: UndoReason[]; // empty when canDelete
  changed: boolean;      // edited, moved, tagged, reassigned or archived since the conversion
  archived: boolean;
  needs: UndoKind[];     // can be deleted only if these are deleted too
};
type UndoPreview = { convertedAt: string; items: UndoItem[] }; // deal, contact, company; no deal item if there is none
type UndoResult = {
  lead: LeadDetail;
  deleted: UndoKind[];
  kept: UndoKind[]; // asked to delete, but the server kept it
};
```

A hidden item has only `kind` and `reasons: ['HIDDEN']`; everything else is null, false or empty.

| Route | Request | `data` |
| --- | --- | --- |
| `GET /leads/:id/undo-conversion` | none | `UndoPreview` |
| `POST /leads/:id/undo-conversion` (200) | `UndoConversionDto` | `UndoResult` |

`UndoConversionDto`: `convertedAt` (`@IsISO8601({ strict: true })`), `deleteAccount`, `deleteContact`, `deleteDeal` (each `@IsBoolean()`, all required).

| Case (both routes) | Status and message |
| --- | --- |
| No permission | 403, the standard message |
| Lead missing or out of scope | 404 "Lead not found" |
| Lead archived | 409 "Unarchive this lead before undoing its conversion" |
| Lead not converted, or `convertedAt` is another conversion | 409 "This conversion was already undone or changed. Refresh to see the lead." |
| Deadlock twice, or a foreign key stops a deletion (P2003) | 409 "These records are being changed right now. Try again." Nothing is saved |

`LeadDetail.actions` gains `undoConversion: boolean`: LEADS configure, status `CONVERTED`, not archived. List rows do not get it.

## 5. Service rules

### 5.1 What can be deleted

A pure function `planUndo(facts, wanted)` in `conversion/undo-plan.ts` decides, for the preview and again for the POST. A record is deleted only if it was asked for **and** the server finds it deletable under the locks. Otherwise it is kept and listed in `kept`; the rest of the undo goes ahead.

Common to all three: created by this conversion, visible to the actor, and the actor has **Delete on that module** as well as `LEADS.configure`. The seed gives Admin Delete on Companies, Contacts and Deals, so nothing is blocked by default.

| Record | Also requires | `needs` |
| --- | --- | --- |
| Deal | not Won; no other lead points to it | none |
| Contact | no other deal uses it; no other lead converted into it; no notes or files of its own | the deal, if the deal uses this contact |
| Company | status `PROSPECT`; no other contacts, deals, child companies or lead conversions; no notes or files of its own | the contact and the deal, if they belong to this company |

- Archived records count as use, because foreign keys still point at them.
- **Still deletable:** an edit, a reassignment, a stage move (Lost included), added tags, archiving. The dialog says "Changed since the conversion", and the item stays ticked. `changed` is `updatedAt > convertedAt`; `convertedAt` is set after the records are created.
- An **existing** contact that this conversion linked to the new company keeps that link (it is never changed), so the company stays. The admin can first move that contact away, then undo.
- **Extension point:** each module answers for its own record through `undoFacts`. Features 14 to 24 add their relation there as `OTHER_RECORDS` (tasks, quotations, proformas, engagements, payments). If one forgets, the `RESTRICT` foreign key refuses and nothing is saved.

### 5.2 The transaction

`ConversionService.undo`, `BULK_TX_OPTIONS`, retried once on deadlock like `convert`. Lock order is plan 13 section 5.7: Lead, Account, Contact, Deal.

1. `LeadsService.lockForUndo`: lock the lead `FOR UPDATE` in scope; check archived, `CONVERTED` and `convertedAt`; return the three ids and two flags.
2. `accounts.undoFacts`, then `contacts.undoFacts`, then `deals.undoFacts`, each with `lock: true`: lock the row `FOR UPDATE` by tenant, **then** read the facts in a second query. The lock stops anyone adding a contact, deal or note to it until we finish. They return `visible`, and a name only when visible. They look at other modules' links only through Prisma relation filters, as `PipelinesService.removeStage` does.
3. `planUndo`.
4. `LeadsService.completeUndo`: guarded update (`status: CONVERTED`, same `convertedAt`) to `QUALIFIED`; clear `convertedAt`, the three ids and both flags; raise `updatedAt` as `update` does. Exactly one row, else 409.
5. `unlinkLeadConversion` in Activities and Attachments: for this `leadId`, clear `accountId` where it is the converted company, and separately `contactId` where it is the converted contact. Notes and files are never deleted and storage is not touched. `leadId` stays, so the `has_link` checks hold.
6. Delete in this order: deal (history, then the deal), contact, company, through `deleteForUndo(tx, user, id, leadId)` in each module's service. Each checks Delete itself, deletes by id and scope, requires exactly one row, and writes its audit row. Tag links go by the existing cascade.
7. Audit `lead.conversion_undone`.

- **Double submit:** the second request waits for the lock, then gets the 409. `convertedAt` also stops an old dialog from undoing a newer conversion.
- **Race with convert:** both lock the lead first. Convert either sees `CONVERTED` and writes nothing, or runs after the undo as an ordinary new conversion.
- `convertedDealId` is cleared, so its unique index never blocks the next conversion.
- `convert` passes `accountCreated: Boolean(dto.newAccount)` and `contactCreated: Boolean(dto.newContact)` to `completeConversion`. Change its ids to one object argument and update the existing specs.

### 5.3 Converting again

Deleted records free their email and website, so the same details work at once. For records that stay:

| What stays | What staff see in Convert lead (already built) |
| --- | --- |
| Active contact with the lead's email or phone | "Already in your contacts" with **Use**, which also picks its company |
| Active company with the same name or email domain | "Use an existing company" is preselected with the match as a button; it can also be searched by website |
| Archived, at an archived company, or assigned to someone they can't see | Not offered, and creating it again gives a 409 on the field |

Only the last row needs a change: add to both existing messages in `convert` "If you can't find it, ask an admin: it may be archived or assigned to someone else." An admin then unarchives or reassigns it. The undo dialog warns about an archived record that stays (6.2).

### 5.4 Audit and History

| Action | Payload |
| --- | --- |
| `account.deleted` | `before: { name, ownerId, leadId }` |
| `contact.deleted` | `before: { name, ownerId, leadId }`; no email or phone |
| `deal.deleted` | `before: { title, amount, currency, stage, ownerId, leadId }`; amount as a string, stage as its name |
| `lead.conversion_undone` | `before: { accountId, contactId, dealId? }`, `after: { deleted: UndoKind[] }` |

- The row itself gives the actor, the time and the record id. Earlier audit rows of a deleted record stay; `AuditLog` has no foreign key to it.
- Only `lead.conversion_undone` joins `RECORD_HISTORY_ACTIONS` (LEAD). The earlier "converted this lead" entry stays. The `*.deleted` rows are for the audit viewer (27), because a deleted record has no page.
- `HistoryAction` gains `CONVERSION_UNDONE`, and `HistoryItem` gains `deletedKinds: UndoKind[]` (empty for other actions). Kinds only, never names, so a reader without Companies view learns no name.
- No broken links: lead History shows no company, contact or deal links. If another record's History mentions a deleted company or contact, its name cannot be resolved and the existing "you can't see" text is shown, without a link.
- Logs: `[conversion:undo] actor lead deleted=ACCOUNT,CONTACT`, ids and kinds only.

### 5.5 Invariants (architecture.md)

Apply as written: "Every service method that touches owned records takes the current user and applies company + permission scope…", "Attachments stream only after permission + scope checks on the parent record.", "Modules communicate through domain events or provider interfaces; no module imports another module's repository or reaches into its tables.", "Every RTK Query mutation defines correct `invalidatesTags`."

New wording (developer decision, 2026-12-17):

| Now | New |
| --- | --- |
| "Lead conversion is one transaction and is idempotent: a `CONVERTED` lead cannot be converted again." | "Lead conversion is one transaction and is idempotent: a lead cannot be converted again while it is `CONVERTED`. Undoing a conversion needs `LEADS.configure`, is one transaction, returns the lead to `QUALIFIED`, and never changes records that existed before the conversion." |
| "`DealStageHistory` and `AuditLog` are append-only — no update or delete paths." | "`DealStageHistory` and `AuditLog` are append-only — no update or delete paths. One exception: when undoing a lead conversion deletes a deal, that deal's whole stage history is deleted with it, in the same transaction. `AuditLog` has no exception." |
| "Records are archived (`archivedAt`) rather than hard-deleted unless the entity explicitly allows deletion; archived records are excluded from lists and reports by default." | "Records are archived (`archivedAt`) rather than hard-deleted unless the entity explicitly allows deletion; archived records are excluded from lists and reports by default. One exception: undoing a lead conversion may permanently delete the company, contact and deal that the same conversion created, only while nothing else uses them, with an `AuditLog` row for each." |

**Events:** none.

## 6. Frontend contract

Paths are `client/src/...`. Nothing to install.

### 6.1 RTK Query: `store/api/leadConversionApi.ts`

- `getUndoPreview(id)`: no tags and `keepUnusedDataFor: 0`; used with `refetchOnMountOrArgChange: true` and only while the dialog is open. No tags, so the mutation does not refetch it into a 409.
- `undoConversion({ id, convertedAt, deleteAccount, deleteContact, deleteDeal })`: on success writes `result.lead` into `getLead`, as `convertLead` does. Success invalidates everything `convertLead` does except the currency tag, plus `DealStageHistory` and `Tag`. An error invalidates `{Lead, id}`.
- `types/index.ts`: the types in section 4, `actions.undoConversion`, `CONVERSION_UNDONE`, `deletedKinds`.

### 6.2 `components/leads/UndoConversionDialog.tsx`

`LeadHeader`'s menu gains **Undo conversion** after Reassign when `lead.actions.undoConversion`; the menu's own condition includes it. `LeadWorkspace` mounts the dialog as it does `ConvertLeadDialog`, and closes it in the same cleanup.

`Dialog`, one column, no boxes around rows:

- **Title:** "Undo conversion?" **Text:** "{lead} goes back to Qualified with its notes and files. You can convert it again."
- **"Delete permanently":** one `Checkbox` row per deletable item: name, then "Company", "Contact" or "Deal" in muted text. Ticked by default. Muted note when it applies: "Changed since the conversion." Below the list: "This can't be reversed. Untick anything you want to keep."
- Unticking an item also unticks and disables the items that need it, with "Stays, because its deal stays" or "Stays, because its contact stays". Ticking it again restores them.
- **"These stay as they are":** the other items with their reason. Hide an empty section.

| Reason | Text |
| --- | --- |
| `NOT_CREATED` | "Not added by this conversion, as far as we can tell." |
| `HIDDEN` | "A company you can't see." / "A contact you can't see." / "A deal you can't see." |
| `NO_PERMISSION` | "You don't have permission to delete it." |
| `WON` | "This deal is won." |
| `CLIENT` | "This company is a client." |
| `OTHER_CONTACTS` | "Other contacts are at this company." |
| `OTHER_DEALS` | "Other deals use it." |
| `OTHER_LEADS` | "Another lead was converted into it." |
| `OTHER_COMPANIES` | "Other companies belong to it." |
| `OTHER_RECORDS` | "It has its own notes, files or other records." |

- A staying contact or company that is archived adds: "It is archived. Unarchive it before using the same details again."
- A staying deal adds: "It will no longer be linked to this lead."
- **Buttons:** Cancel, and **Undo and delete** (destructive style), or **Undo conversion** (solid blue) when nothing is ticked. "Undoing…" while saving; the dialog cannot close then, and a ref blocks a second click.
- **States:** skeleton rows while loading, with the main button disabled; error `Alert` with Retry. A failed save shows the server's message in the dialog and loads the preview again, so the ticks match what is true now. If that answers that the conversion is gone, close with the message as a toast.
- **Toast:** "Conversion undone. The company, contact and deal were deleted." naming only what was deleted, or just "Conversion undone." If `kept` is not empty, add "The company was kept because it is in use." Focus goes to `#lead-heading`.

### 6.3 Other places

- `RecordHistory`: "undid the conversion", plus " and deleted the company, contact and deal" from `deletedKinds`. `LeadActivity` markers: add `CONVERSION_UNDONE`.
- `ConvertedLeadRecords`, the board, the status path and the header need no change: they follow the status and conversion fields. The lead moves from Converted to Qualified on the board.
- No `PermissionGate`: the server's `actions.undoConversion` decides, as for the other menu items.

## 7. Tests

**Automated (pure unit specs):**

- `conversion/undo-plan.spec.ts`: everything created and unused is deletable; each reason in the table; unticked or kept deal keeps its contact and company; kept contact keeps its company; a contact moved to another company does not; asked-for but not created is never deleted; no name for a hidden item; lead without a deal.
- `conversion.service.spec.ts`: existing cases with the new argument; the created flags for new and existing records; undo order (lead update before deletes; deal, contact, company); a second undo and another `convertedAt` are refused with nothing written; an archived lead is refused; no configure is refused.
- Audit specs: the new action maps to History with kinds only; `contact.deleted` has no email or phone.

**Database check** (`db-schema`, in a transaction that always rolls back): deleting a stage history row is refused without the setting and with another deal's id; allowed with the right id; UPDATE and TRUNCATE refused even with it; after the rollback the same connection refuses again. Report how many old conversions the backfill marked, as counts only.

**Manual (developer):**

1. Convert a lead with a new company, contact and deal, with a note and a file on the lead. As Admin, undo it with everything ticked. The lead is Qualified with its note and file; the three records are gone.
2. Convert it again with the same email and website. It works. Activity shows converted, undone, converted.
3. Undo, but untick the deal: the contact and company untick too and all three stay. Convert again: "Already in your contacts" offers the contact.
4. Convert into an existing company and contact, then undo: both are listed as staying and are unchanged.
5. Add a second contact to the created company, then undo: the company stays with the reason; the contact and deal are deleted.
6. Move the deal to Negotiation, edit the contact and add a tag, then undo: "Changed since the conversion", and deletion works.
7. A lead converted before today: check that the dialog's two lists are right before you confirm.
8. Open the dialog in two windows and confirm in both: the second says it was already undone.
9. As Manager and Sales: no Undo conversion in the menu.

**Deferred to the combined test pass:** both routes per role and scope, other-tenant ids, real races (undo against convert, adding a contact or deal, a deadlock), rollback when a foreign key refuses.

## 8. Work split

1. `db-schema`: schema, migration, database check, generate the client.
2. In parallel: `backend-api` (undo plan, the five services, audit, specs) and `frontend-ui` (types, slice, dialog, menu, History).
3. `test-writer`: not run (lean testing).
4. Typecheck, lint, build and unit tests; developer manual test; one `invariant-reviewer` pass (focus: 5.1, 5.2, the trigger, hidden names).
5. `docs-keeper`: build plan, tracker, registry. The orchestrator updates `architecture.md` (5.5, and an undo flow under Lead conversion) and `db-schema.md` (the two lead columns, the stage history exception, the `*.deleted` actions).

## 9. Open questions

None.

### Settled here

- A won deal does not stop the undo. The deal, its contact and its company stay, and the lead goes back to Qualified.
- Deleting needs Delete on that module as well as `LEADS.configure`.
- If something came into use after the dialog opened, the server keeps it and says so, instead of refusing the whole undo.

### Conflicts in the docs

| Docs say | This plan |
| --- | --- |
| architecture: the three invariants in 5.5 | Single exceptions, new wording in 5.5 |
| db-schema: `DealStageHistory` is append-only | Add the same exception |
| plan 13, 5.5: an already converted lead never gets a late deal | Still true while it is converted; after an undo it is a new conversion |
| architecture: conversion takes `createDeal?, deal?` | Known from plan 13; the built field is `newDeal` |
| tracker, open decision on erasure: the audit log keeps personal details | Still open; this adds the deleted contact's name |

## 10. Change, 2026-12-17: closed deals block the undo

Developer: "if the deal entered the final stage won or lost then it shouldn't allow to convert the related lead because it will mess things up. otherwise only for admin and superadmin it's fine". **This section overrides everything above that says otherwise**, including "a won deal does not stop the undo" (9) and "Lost included" (5.1).

- If the lead's own deal (`convertedDealId`) is in a Won or Lost stage, the whole undo is refused for everyone, Super Admin included. Nothing changes. The stage type decides, never the stage name. Archived and hidden deals count too.
- Reopening a lost deal (moving it to an open stage) makes the undo possible again.
- `UndoPreview` gains `blocked: 'WON' | 'LOST' | null`. When blocked, `items` is empty. The reason `WON` is removed from `UndoReason`.
- POST refuses with 409, checked on the deal and stage after the deal row lock, before anything is written:
  - Won: "This lead's deal is won, so the conversion can't be undone."
  - Lost: "This lead's deal is lost, so the conversion can't be undone. Reopen the deal first."
- `actions.undoConversion` stays as it is, so the menu item is shown and the dialog explains why. When blocked, the dialog shows only that message and a Close button, no lists and no destructive button.
- Other closed deals of the same company or contact do not block the undo; they keep the company or contact as before (`OTHER_DEALS`).
- Tests: `planUndo` blocked for Won and Lost, allowed after reopening; POST on a closed deal writes nothing. Manual: mark the deal lost, try to undo (refused), reopen it, undo (works).
