# Build Plan

## Core Principle

Full page UI and its real data path are built together whenever the Prisma model exists. Seed representative development records, expose them through the matching NestJS module, and consume them through RTK Query before presenting the page for review. Mock-only screens require explicit developer approval. Every feature must be visible and testable before moving to the next. No invisible backend phases.

Status markers: `[ ]` not started, `[~]` in progress, `[x]` done and verified. Verification evidence goes in `progress-tracker.md`.

---

## Phase 1 — Foundation

Implementation order: Database schema → Auth → Roles & permissions → Users & teams → App shell.

### 01 Database Schema
- Prisma schema for Company, User, CompanyRole, RolePermission, RefreshSession, Team plus initial migration and idempotent seed (five built-in roles, admin user from env)
- [x] Done

### 02 Auth
- **Backend:** `POST /auth/login`, `/auth/refresh`, `/auth/logout`, `GET /auth/me`, password change; Passport JWT, global `JwtAuthGuard`, `@Public()`, bcrypt, rotating hashed refresh sessions in httpOnly cookies
- **Frontend:** login page, `authApi`, `authSlice`, `/auth/me` rehydration, protected layout
- **Test:** login → reload keeps session → refresh rotates → logout revokes
- [x] Done

### 02a Forgot Password
- Emailed one-time reset link via SMTP, 30-minute expiry, single use, all sessions revoked on reset
- Env: `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`; when SMTP is unset in dev, the reset link is logged to the server console
- Fills the reserved `data-slot="login-forgot-password"` placeholder in `LoginForm`
- [x] Done (developer decision, 2026-12-14: accepted on the developer's manual test). Note: DB e2e specs (`test/password-reset.e2e-spec.ts`, `test/password-reset-units.e2e-spec.ts`) were written but not run; they run at the Phase-end full `test:db`.

### 03 Roles & Permissions
- **Backend:** `roles` module, `PermissionGuard`, `@RequirePermission`, `ownerScope()` helper, permission matrix CRUD (Super Admin)
- **Frontend:** `/settings/roles` matrix editor, `PermissionGate`, permission-aware navigation
- **Test:** guard tests for each built-in role and each scope (Own / Team / Company)
- [x] Done (developer decision, 2026-12-14: accepted on the developer's manual test plus one reviewer pass; automated tests deferred). Note: DB suites `server/test/roles.e2e-spec.ts` and `server/test/owner-scope.e2e-spec.ts` were written but not run; plan §7 unit specs `permission.guard.spec.ts` and `owner-scope.spec.ts` were not written. Gap tracked as an open item in `progress-tracker.md`.
- Forward notes (from plan 03 §8): 04 adds the role options endpoint `GET /users/role-options` and changing the default role / `isDefault`; 05 renders `lib/navigation.ts` `NAV_ITEMS`; 08 writes role change audit rows (replacing the `[roles:<method>]` log lines).

### 04 Users & Teams
- **Backend:** `users` module — create/deactivate users, assign role and team, set team manager; add `GET /users/role-options` and the default-role / `isDefault` change (from 03 forward notes)
- **Frontend:** `/settings/users` list + dialogs
- **Test:** deactivated user cannot log in; team scope resolves correctly
- [x] Done (developer decision, 2026-12-14: accepted on the developer's manual test plus one reviewer pass; automated tests deferred). Note: no automated tests were written for 04. The Test line above is not automated. DB suites `server/test/roles.e2e-spec.ts` and `server/test/seed.e2e-spec.ts` now expect the old ROLES behaviour and must be updated at the combined test pass.

### 05 App Shell
- Sticky header, sidebar, mobile bottom nav, skip link, theme tokens, `AppShell` registered in `ui-registry.md`
- Render `client/src/lib/navigation.ts` `NAV_ITEMS` (from 03 forward notes), filtered by `PermissionGate` / permissions
- [x] Done (developer decision, 2026-12-14: accepted on the developer's manual test plus one reviewer pass; no automated tests, which is the agreed process). Validation: client `npx tsc --noEmit`, `npm run lint`, `npm run build` pass, all protected routes Partial Prerender. Frontend only, no API or Prisma changes. Plan: `context/plans/05-app-shell.md`. This completes Phase 1.

---

## Phase 2 — Accounts & Contacts

### 06 Accounts (shown to staff as "Companies")
- Model + `accounts` module + `/companies` list/detail (`/accounts` redirects); normalized domain uniqueness, duplicate warning, tags, parent account, archive
- [x] Done (developer decision, 2026-12-15: accepted on the developer's manual test of the list, create form, detail page and edit form, including the review fixes; plus two invariant-reviewer passes, no blockers left). Automated DB, permission and scope tests are deferred to the combined test pass before real data (see Open decisions). Plan: `context/plans/06-accounts.md`.

### 07 Contacts
- Model + `contacts` module + `/contacts` list/detail; link to account, normalized email/phone, duplicate warning
- [x] Done (developer decision, 2026-12-15: the orchestrator's manual test list asked the developer to reply "start the review" when everything worked, and the developer replied with exactly that; lean testing, so no automated per-feature tests). One invariant-reviewer pass: no blockers, 3 should-fix and 4 nits, all fixed after the manual test; those fixes were checked by typecheck, lint, build and unit tests. The developer then tested the fixes by hand and reported "tested all working fine" (2026-12-15). Automated DB, permission and scope tests are deferred to the combined test pass before real data (see Open decisions). Plan: `context/plans/07-contacts.md`.

### 07a Multi-select List Filters
- Contacts and Companies filters take several values per field: any of them matches within a field, fields combine with AND, scope unchanged. No Prisma changes. Users and Teams keep their filters. Standing rule for later lists (`ui-rules.md`, `code-standards.md`). Plan: `context/plans/07a-multi-select-filters.md`
- [x] Done (developer decision, 2026-12-15: accepted on the developer's manual test, which the developer answered "filters work"; per-item results not recorded). Server and client typecheck, lint and build pass; server unit tests 98 of 98. No separate invariant-reviewer pass was run; the orchestrator read the main server and client code. Deferred scope and e2e checks are on the combined test pass list (see Open decisions).

### 08 Ownership & Reassignment
- Single and bulk reassignment for companies and contacts, optional related contact moves, and record handover from Users and Deactivate
- Scoped owner picker, page selection and per-record History
- Audit rows for companies, contacts, roles, users, teams and password resets
- [x] Done (developer decision, 2026-12-16: the developer finished the build with Codex and asked for it to be checked and marked done). The orchestrator read the server and client code against the plan and found no blockers; typecheck, lint and build pass on both sides, server unit tests 104 of 104. No results were reported for the manual test list in [plan 08](plans/08-ownership-reassignment.md#7-tests), and no separate invariant-reviewer pass was run. Automated DB, permission, scope and race tests are deferred to the combined test pass before real data.

---

## Phase 3 — Leads

### 09 Lead Sources & Tags
- Settings pages and APIs
- [x] Done (developer decision, 2026-12-16: the developer tested it and asked for three changes (drag reorder of lead sources, no "Built in" label, whole-tag colour), then replied "09 is done". Per-item results were not reported. Server and client typecheck, lint and build pass; server unit tests 117 of 117. One invariant-reviewer pass: no blockers. All findings were fixed except one note (accounts and contacts write tag links directly), deferred to feature 10. DB, e2e and race tests are on the combined test pass list. Plan: `context/plans/09-lead-sources-tags.md`.)

### 10 Leads
- Lead CRUD and archive, scoped reassignment, status changes, filters, duplicate warnings, form answers, notes, private files and History.
- Use **Assigned to** for the responsible person, **Reassign** for the action and **Assign to** for the person picker.
- [x] Done. The developer tested lead CRUD and approved moving to feature 11. Additional checks are recorded in [plan 10](plans/10-leads.md#7-tests). The board view (plan 10 section 10, added 2026-12-16) was reviewed with feature 12 (invariant-reviewer: no blockers; 4 should-fix and 1 nit, all fixed; the fixes were read by the orchestrator, not re-reviewed). The developer replied on 2026-12-16 that they had tested the leads board (no per-item results).

### 11 Lead Conversion
- Convert a qualified lead by matching or creating a company and contact. Link its notes and files and record the conversion in one transaction. Verify that retrying creates no duplicates.
- Deal creation follows in feature 13.
- [x] Done (developer decision, 2026-12-16: the developer had it to test and asked to mark it done). Server and client typecheck, lint and build pass; server unit tests 149 of 149. One invariant-reviewer pass (with feature 10): no blockers. Newly created companies and contacts keep the lead's assignee. [Feature plan](plans/11-lead-conversion.md)

### 11a Undo Conversion
- Admin and Super Admin undo a lead conversion made by mistake. The company, contact and deal that the conversion created are permanently deleted (not archived); each can be unticked to keep it. A won or lost deal blocks the undo. Afterwards the lead is Qualified again, with its notes and files. [Feature plan](plans/11a-undo-conversion.md)
- [x] Done (developer decision, 2026-12-17: the developer tested it by hand and said "undo is done"). Validation on the current tree: server `tsc` 0, eslint clean, build passes, jest 269 of 269 (36 suites); client `tsc` 0, lint 0, build passes. One invariant-reviewer pass, findings fixed, no blockers open. The undo was also run through the real services on the dev DB in rolled-back transactions. Not run: `test:db`, e2e, concurrency. Migration `20261217100000_add_undo_conversion`. Server: `server/src/conversion`, `server/src/common/undo.ts`, and the undo facts and delete methods of accounts, contacts and deals.

---

## Phase 4 — Pipeline & Deals

### 12 Pipelines & Stages
- Configurable stages (default: Proposal → Negotiation → Awaiting Payment → Won / Lost), probability, WON/LOST types; converted deals start at the first stage
- [x] Done (developer decision, 2026-12-16: the developer replied "yes I tested I think can move to 13" after test lists for Deal stages and the leads board; no step results reported). One pipeline; Awaiting Payment, Won and Lost fixed at the end (rename only); starting chances 30/60/90 for the default open stages. Server and client typecheck, lint and build pass; server unit tests 169 of 169. One invariant-reviewer pass with the leads board: no blockers. Not run: `test:db`, e2e, real concurrent requests. Plan: `context/plans/12-pipelines-stages.md`.

### 13 Deals
- CRUD, kanban + list, stage history, lost reason; converting a lead always creates a deal
- [x] Done (developer decision, 2026-12-17: the developer replied "13 is done start 14"; no per-item test results reported). Server and client typecheck, lint and build pass; server unit tests 227 of 227 (35 suites). One invariant-reviewer pass: no blockers; 2 should-fix and 6 nits, all fixed, fixes not re-reviewed. The reviewer also rechecked the leads board after its move logic moved to `useBoardMoves`: no finding. Migrations `20261216180000_add_deals` and `20261216180100_add_deals_constraints` applied with `migrate deploy`. Not run: `npm run test:db`, e2e, real concurrent requests, browser checks by the orchestrator. Plan: `context/plans/13-deals.md` (section 9 answers, 2026-12-16).

---

## Phase 5 — Activities, Tasks, Lead Follow-up

### 14 Activities & Timeline
- Add calls, meetings, emails and the combined timeline. Extend notes beyond leads.
- Note (from feature 10): lead notes (`LeadNotes`) and the lead's Activity tab already exist, so this feature covers notes for other records and the calls, meetings, emails and combined timeline.
- [x] Done (developer decision, 2026-12-17: the developer tested it and replied "14 is done"; no per-item results reported). Server: `tsc` 0, eslint clean, `npm run build` passes, jest 324 of 324 (39 suites). Client: `npx tsc --noEmit` 0, lint 0, `npm run build` passes. One invariant-reviewer pass: no blockers; 2 should-fix and 8 nits, all fixed except one nit (two components in `ActivityEntry.tsx`). The layout changes asked for after the plan were not re-reviewed. Migration `20261217150000_add_activities_to_all_records` applied to the dev DB; migrate status up to date, no drift. Not run: `npm run test:db`, e2e, concurrency races. Plan: `context/plans/14-activities-timeline.md`. Records: `progress-tracker.md` (2026-12-17, Feature 14).

### 15 Follow-ups
- One concept, follow-ups, instead of tasks (developer decision, 2026-12-17): `/follow-ups`, a card on every record, `nextFollowUpAt` on leads, and an automatic plan that starts when a new lead becomes Attempted to contact or Contacted, set under Settings > Follow-ups. [Feature plan](plans/15-follow-ups.md)
- [x] Done (developer decision, 2026-12-17: the developer tested it by hand and confirmed it; no per-item results reported). Server: `tsc` 0, eslint clean, `npm run build` passes, jest 418 of 418 (44 suites). Client: `npx tsc --noEmit` 0, lint 0, `npm run build` passes. One invariant-reviewer pass: no blockers; 4 should-fix, all fixed. Migration `20261217170000_add_follow_ups`. Not run: `npm run test:db`, e2e, real concurrency, `seed-dev-follow-ups.ts`. Plan: `context/plans/15-follow-ups.md`. Records: `progress-tracker.md` (2026-12-17, Feature 15).

### 16 Attachments
- Files on leads, companies, contacts and deals, each with a Files card. A company's, contact's or deal's card also shows the files of the records that belong to it, each with a link to where it was added. Upload with progress and Take photo on phones; rename; delete; a clean-up job for leftover content. S3 is decided against for now: a private folder on our own server (developer decision, 2026-12-17). [Feature plan](plans/16-attachments.md)
- Note (from feature 10): leads already had private files (`LeadFiles`). They now use the same card, API and dialogs as the other records (`RecordFiles`, `attachmentsApi`); `LeadFiles` and `useLeadFiles` are removed.
- [x] Done (developer decision, 2026-12-17: the developer was given a manual test list and replied "commit"; no per-item results were reported). Server: `tsc` 0, eslint clean, `npm run build` passes, jest 447 of 447 (47 suites). Client: `npx tsc --noEmit` 0, lint 0, `npm run build` passes. One invariant-reviewer pass: no blockers; 4 should-fix, all fixed; 12 nits, all code nits fixed except that `enableShutdownHooks()` is not called in `main.ts`, and the docs nits are done in the docs update. The fixes were checked by the runs below but not re-reviewed. Migration `20261217190000_add_attachments_to_all_records` applied to the dev DB. Not run: `npm run test:db`, e2e, real concurrency, a real client against a real server, a real PDF in preview, a real phone camera, HEIC and iPhone download. Records: `progress-tracker.md` (2026-12-17, Feature 16).

---

## Phase 6 — Reminder Engine (before any reminder-dependent feature ships)

### 17 Reminder Engine Core
- `ReminderRule`/`ReminderEvent`, planner, database-polled dispatcher (no Redis or BullMQ, developer decision 2026-12-18), `InAppChannel`, `EmailChannel` via `MailService`, resolver interface, send-time revalidation, `/settings/reminders` UI, header bell and notifications list
- First subjects: `FOLLOW_UP_DUE` (open follow-ups only)
- **Test:** rule edit affects only pending events; duplicate planning creates no duplicates; completed subject is skipped
- [x] Done (developer decision, 2026-12-18: the developer tested it in the browser and replied that it is working, then asked to commit; no per-item results reported). Server: `tsc` 0, eslint clean, `npm run build` passes, jest 546 of 546 (52 suites). Client: `npx tsc --noEmit` 0, lint 0, `npm run build` passes. One invariant-reviewer pass: no blockers; 2 should-fix and the nits fixed, except a second `CLIENT_URL` provider in `reminders.module.ts`, left open. The fixes were rerun on the dev DB but not re-reviewed. Migrations `20261218090000_add_reminders_and_notifications` and `20261218090100_fix_reminder_rule_timing_nulls` applied to the dev DB. Not run: `npm run test:db`, e2e, real concurrency, a real SMTP email, phone layouts. Plan: `context/plans/17-reminder-engine.md` (section 9 answers, 2026-12-18). Records: `progress-tracker.md` (2026-12-18, Feature 17).

---

## Phase 7 — Catalog & Quotations

### 18 Service Catalog & Packages
- Services, packages, interval prices; settings UI
- [x] Done (developer decision, 2026-12-19: the developer tested it in the browser and reported it working; no per-item results were reported). Built and committed in `95f1405` (2026-12-18). Validation after the review fixes: server `tsc` 0, lint clean, `npm test` 607 of 607 (59 suites); client `tsc` 0, lint clean, `npm run build` passes; `prisma migrate status` up to date. One invariant-reviewer pass on the commit (2026-12-19): no blockers; 2 should-fix and 4 nits, all fixed; the fixes were not re-reviewed. Not run: `test:db`, e2e, concurrency and the plan 18 section 7 deferred checks (see Open decisions). Plan: `context/plans/18-service-catalog.md`.

### 19 Quotations
- Items from catalog/packages, server-side totals, VAT setting, versions, PDF, email send, statuses, expiry reminders
- [x] Done (2026-12-19: validation passed, the rolled-back DB run passed and one invariant-reviewer pass reported no blockers; the developer's manual test is pending). Validation: server `tsc --noEmit` exit 0, lint clean, build passes, `npm test` 1028 of 1028 (76 suites); `npm run test:db -- test/quotations.e2e-spec.ts` 29 of 29; `prisma migrate status` up to date. Client: `tsc` exit 0, lint clean, `npm run build` passes. Reviewer findings were fixed and not re-reviewed. Open should-fix: the Noto Sans font files are not in `server/assets/fonts/` (see `progress-tracker.md` Open decisions). Plan: `context/plans/19-quotations.md`. Records: `progress-tracker.md` (2026-12-19, Feature 19).

### 19a Quotation Templates
- Reusable quotation templates in Settings > Quotation templates: sections, a block editor for the text, brand colours, a brand image library, number-format settings and a PDF preview. Quotations choose a template at create, can override it on a draft (Change template), and freeze a snapshot at send. The PDF is rendered as HTML by headless Chromium through puppeteer (pdfkit removed; puppeteer added to the approved list). Numbering uses one shared yearly counter with a configurable pattern, for example `{PREFIX}/{YYYY}/{MM}/{SEQ}`. Two standard templates are seeded from the firm's Word quotations. [Feature plan](plans/19a-quotation-templates.md)
- [~] In progress (developer decision, 2026-12-19: the work is split into 19a and 19b). Built and validated on 2026-12-20 (server `tsc`, lint, build, `npm test` 1345 of 1345; client `tsc`, lint, build; real Chromium render of the seeded default template checked by eye). Not done: `npm run test:db` for `test/quotations.e2e-spec.ts` and the new `test/quotation-templates.e2e-spec.ts` (compiled, not run); the opt-in Chromium spec `src/pdf/chromium.int-spec.ts`; the template-create lock test; the developer's manual test. Reviewer fixes were not re-reviewed. Records: `progress-tracker.md` (2026-12-20, Feature 19a).

### 19b Online quotation link, e-signature and Stripe payment
- Customer link, typed name plus drawn signature with an audit trail, offline signed upload on Accept (developer decision, 2026-12-19).
- Stripe hosted Checkout from our own proforma page. The payment link goes with the proforma, not the quotation (developer decision, 2026-12-21; plan 20 section 9, D4, corrected 2026-12-22). The quotation link is for reading, accepting and signing only; quotations take no new payments. The first period is paid through its first-payment proforma (feature 20), later periods through their own proformas. No Stripe subscription.
- Built in two parts, each with its own migration, manual test and commit. Part A: link, public page, online signature, signed PDF, offline signed copy, no Stripe. Part B: Stripe payment on top of Part A.
- [x] Done (2026-12-21). Part A done (committed `00ef454`, 2026-12-21; the developer replied "commit and start Stripe"). Part B (Stripe) built and committed as `6bb3c10` (2026-12-21); the developer's test with a Stripe sandbox worked (no per-item results). The invariant-reviewer reported one blocker and 6 should-fix; all fixed and confirmed closed in a second pass. Server and client builds pass. Part A records: `progress-tracker.md` (2026-12-21, Feature 19b Part A). Part B records: `progress-tracker.md` (2026-12-21, Feature 19b Part B). Plan: `context/plans/19b-online-quotation-and-payment.md`.

### 20 Proforma Invoices
- From quotation or deal, own numbering, PDF, send
- Proforma payment link: the payment link goes with the proforma (developer decision, 2026-12-21; plan 20 section 9, D4, corrected 2026-12-22). A proforma gets its own Stripe payment link through `online-payments`, a second payment subject. The first proforma is made and emailed automatically after an online acceptance. A first payment is never charged twice, whichever document it went through; payments already made on quotations stay valid.
- [x] Done (2026-12-22). Part B was re-reviewed by invariant-reviewer: no blockers. Follow-up fixes made after the re-review (committed with feature 21): a send that succeeds when the read after commit fails now answers "The quotation/proforma was sent, but this page could not be refreshed. Reload the page" (MSG_SENT_RELOAD) and logs a safe warning; the first-proforma registry kick logs a warning instead of an empty catch; AutoProforma lookups use `findFirst` with `companyId`. One lock-order nit was left as is (no deadlock possible). The server build check passed. Records: `progress-tracker.md` (2026-12-22, Feature 20 Part B and Feature 20 closure). Earlier status: built in two parts. Part A (committed `be0142f`, 2026-12-21): proforma invoices from a quotation or deal, own numbering, PDF, send and resend, mark as paid by hand, later periods, cancel and remake; built and verified on the dev DB and in the browser, with the gaps listed in `progress-tracker.md` (2026-12-21, Feature 20 Part A). Part B (2026-12-22): online link, `/p` page, Stripe payment on the proforma, automatic first proforma after online acceptance, end of payment on quotations; recorded in `progress-tracker.md` (2026-12-22, Feature 20 Part B). Not marked done: the one reviewer blocker was fixed, but the fixes were not re-reviewed, and the server build was not reported. Plan: `context/plans/20-proforma-invoices.md`.
- Deferred cleanup (not part of Part B): migration B2 `20261223090000_drop_quotation_allow_payment` (drops `QuotationLink.allowPayment`) and deleting the client route `/q/return`. Do them only when every server runs the Part B code and `SELECT count(*) FROM "OnlinePayment" WHERE "quotationId" IS NOT NULL AND "status"='OPEN'` returns 0. Until then `prisma migrate diff` shows that one expected difference.

---

## Phase 8 — Billing

### 21 Onboarding & Engagements
- Quotation accepted → deal to Awaiting Payment → onboarding wizard: one-time vs recurring, monthly/quarterly/yearly, services, billing contacts; creates Engagement (PENDING) + first BillingCycle
- `clients` module + `/clients` list/detail: onboarded accounts only (ACTIVE / PAUSED / CHURNED), Overview and Engagement tabs; Billing tab filled in 22, Services tab in 24
- [x] Done (2026-12-22; plan `context/plans/21-onboarding-and-engagements.md`, section 9 answered 2026-12-22; nine Known-conflicts rows added to `CLAUDE.md` the same day). Built: Prisma `Engagement`, `BillingCycle`, `ClientService`, `ProformaInvoice.billingCycleId` (partial unique index `ProformaInvoice_one_live_per_cycle`), `AuditEntity.ENGAGEMENT`; migrations `20261223120000_add_engagement_enums` and `20261223120100_add_engagements` applied. `POST /deals/:dealId/engagement`: amounts, currency, VAT and interval come from the accepted quotation; setting up a client never makes a bill. `/clients` and `/clients/[id]` (Overview and Engagement tabs). Validation: server `tsc` and eslint clean, `npm test` 1,737 of 1,737 (two parts 614 + 1,123); client `tsc`, lint and build clean; rolled-back API scenarios and browser checks on desktop and 360 px passed; invariant-reviewer found no blockers (fixes recorded in `progress-tracker.md`, 2026-12-22, Feature 21). Not run: `npm run test:db` for the new engagement suites; the dev seed `seed-dev-engagements.ts` (not run). Known gaps handed to 22: a paid first proforma does not yet mark the cycle paid, the client Active or the deal Won; the deal can say Monthly while its accepted quotation is one-time (no warning yet).

### 22 Billing Cycles, Payments, Tax Invoice Attach
- Cycle generation job, record payments (partials), attach Tally tax invoice (manual), email invoice, receivables views
- First payment activates the engagement and account and moves the deal to WON automatically
- **Test:** manual move to WON with no payment is rejected; first payment produces exactly one WON history row even if recorded twice
- [x] Done (2026-12-22)

### 23 Payment Reminders
- `PAYMENT_DUE` / `PAYMENT_OVERDUE` subjects; client + owner + reporting manager + admin recipients
- [x] Done (2026-12-23: the reviewer's re-check of the time-zone blocker fix on commit `9b03210` reported no blockers and "may be marked [x]: yes"). Built on 2026-12-22; records in `progress-tracker.md` (2026-12-22 Feature 23 entry and its 2026-12-23 note). Plan: `context/plans/23-payment-reminders.md`. Not run: `npm run test:db`, the seed, a browser pass by the orchestrator.

---

## Phase 9 — Client Services

### 24 Client Services & Service Cycles
- Assign services to clients, generate cycles, `/services` board, status workflow
- Part A (services, work, board and Services tab) and Part B (files on a piece of work) are built and committed (`597e2f7`, `db70903`). Part B's files are the fifth files home, with delete needing CLIENT_SERVICES Delete.
- [x] Done (developer decision, 2026-12-23: the developer tested part of it in the browser, found it working, and asked for it to be marked tested; this was not a full run of the plan's manual test). Not verified: the seed has not been run, so catalog services keep a 0-day due rule until it is run or they are edited; the hourly job on two servers at once; a future end date taking effect on a later day; concurrent upload against end or a frequency change. Records: `progress-tracker.md` (2026-12-23 entries for Parts A and B, and the 2026-12-23 follow-up). Plan: `context/plans/24-client-services-and-service-cycles.md`.

### 25 Service Reminders
- `SERVICE_DUE` / `SERVICE_OVERDUE` with escalation per rules; document-request reminder to client
- Plan: `context/plans/25-service-reminders.md`. The developer answered all 16 questions "all as recommended" (2026-12-23). The eleven Plan 25 rows were added to the `CLAUDE.md` Known-conflicts table by the orchestrator.
- Part A (staff reminders for service work: `SERVICE_DUE` / `SERVICE_OVERDUE`, "Only for" per rule) is built and committed as `3f76010` (2026-12-23). Server `tsc`, eslint, build check and `npm test` (2,048 passing) and client `tsc`, lint and `npm run build` are reported clean; a rolled-back scenario on the dev DB and one reviewer pass (no blockers, three should-fix fixed) are recorded. Marked tested on 2026-12-23 at the developer's request (see the status below).
- Part B (asking clients for documents: `DocumentRequest`, the documents schedule under Settings > Reminders, "Ask for documents" on a piece of work) is built on 2026-12-23 and committed as `13291b1`. Migrations `20261227090200_add_document_request_enums`, `20261227090300_add_document_requests` and `20261227090350_client_services_send`, applied to the dev DB with `migrate deploy`. Server `tsc --noEmit` clean; `npm test` 166 suites and 2,165 tests passing; `npx eslint src` clean (the last one-file nit was checked on `src/client-services` only). Client `tsc --noEmit` clean; `npm run build` compiled; `npm run lint` clean before the final one-word change, not rerun after it. One reviewer pass: 2 blockers and 5 should-fix, all fixed; a second pass found no blockers and no should-fix, and its three nits were fixed and re-checked by the tests, not re-reviewed. Marked tested on 2026-12-23 at the developer's request (see the status below).
- [x] Done (2026-12-23, developer decision: "mark 25 as tested and start part A"). Marked tested at the developer's request. The orchestrator has no record of a full run of the plan's manual test, and nothing was verified in a browser by the orchestrator. Parts A (`3f76010`) and B (`13291b1`) are committed; validation and the reviewer's pass are as recorded above. Not verified: real SMTP (the fake mailer was used); the "email is not set up" path (simulated by editing the row); two servers dispatching at once; phone layouts. Records: `progress-tracker.md` (2026-12-23, Feature 25 sign-off, Part A and Part B).

---

## Phase 10 — Insight & Hardening

### 26 Dashboard & Reports
- Role-aware dashboards, receivables ageing, service compliance, conversion funnel, revenue
- Plan: `context/plans/26-dashboard-and-reports.md`. The developer answered all 16 questions "all as recommended" (2026-12-23), including the theme change for chart colours and installing the shadcn Chart component (both for Part B). The nine Plan 26 rows were added to the `CLAUDE.md` Known-conflicts table by the orchestrator.
- Part A (the dashboard: numbers only, no charts, no schema change) was built on 2026-12-23 and rejected by the developer the same day ("I need a robust dashboard... charts, stat cards and important data and easy to find"). Its server reads stay. Its validation and reviewer result are in `progress-tracker.md` (2026-12-23, Feature 26 Part A).
- Part A2 (the dashboard, redesigned) replaces Part A's screens. Plan section "Part A2" (from about line 570), registry instructions in A2.6.10. A2, with A2.10 and A2.11 (leads by staff, compact stat cards, lead sources, follow-ups by staff, top clients, top staff, deals created this month), is committed as `5aa39fe`. A2.12 (desk tabs Needs attention, Leads and Follow-ups; date range pickers; calmer tables) is committed as `5ad75f1`. Records: `progress-tracker.md` (2026-12-23 Part A2 entry, and the 2026-12-24 entry). The developer has seen A2 and sent the 2026-12-24 direction; no browser pass has been reported yet.
- Part B (reports pages and tax invoices) is built on the revised contract, plan section "B. Part B, revised (2026-12-24)", answered 2026-12-24 ("all as recommended"; BQ1 to BQ3). Committed as `5ad75f1`. Reports: Sales, Money and Service work tabs; a Tax invoices page under Billing; list filters for late buckets, currencies, companies, closed dates, lost reasons and service outcomes. The `client/src/lib/navigation.ts` question is answered (BQ2): both changes are kept and go in with Part B.
- [x] Done (developer decision, 2026-12-24: browser-tested by the developer and marked done, "mark 26 as done"). Validation on 2026-12-24 (orchestrator, after the review fixes and A2.12): server `tsc` 0, `npx eslint src` 0, `npm test` 203 suites and 2,472 tests passed; client `npx tsc --noEmit` 0, `npm run lint` 0, `npm run build` compiled. Rolled-back dev-DB runs: 491 dashboard comparisons with 0 differences; 91 report comparisons agree (three further mismatches are attributed to the script; see `progress-tracker.md`). One invariant-reviewer pass covered A2.10, A2.11 and Part B: the blocker and should-fix items were fixed. Not reported: A2.12 was not reviewed; per-item browser results (desktop, 390 px, dark view); `npm run test:db`; the reviewer's re-check of the fixes.
- Change after sign-off (developer decision, 2026-12-24; in `CLAUDE.md`): the Money report page and its exports also need BILLING scope Team or Company. Built-in Sales keep the Sales and Service work reports. The developer browser-tested it ("works"). Reviewed with Part C (invariant-reviewer, no finding). Records: `progress-tracker.md` (2026-12-24, Money report entry).

### 27 Global Search, CSV Import/Export, Audit Log Viewer
- Parts: A global search (built 2026-12-24); B CSV and Excel export (built 2026-12-24, browser-tested by the developer 2026-12-24); C import (CSV or .xlsx, dry run first; built 2026-12-24, browser-tested by the developer 2026-12-24); D audit log viewer. Plan: `context/plans/27-search-import-export-audit.md`.
- [x] Done (2026-12-24): all four parts built and browser-tested by the developer (D: "audit log works"); D committed with this record. Parts A and B are committed as `4983d4d`. A (global search) was browser-tested by the developer ("search works", 2026-12-24). B (CSV and Excel export) was browser-tested ("export works", 2026-12-24); its export dialog was then widened to two panes at the developer's request. C (import of leads, companies and contacts, CSV or .xlsx, dry run first) is committed as `0559554` and was browser-tested by the developer on 2026-12-24 ("import works"). D (audit log viewer at `/settings/audit-log`) is built on 2026-12-24 and is not committed or browser-tested yet. Feature 27 stays `[~]` until the developer browser-tests D. Validation and reviewer results are in `progress-tracker.md` (2026-12-24 entries for Parts A to D). Not verified: query timings on large data; for B, the 10,000-row cap with real volume and opening the files in Excel by hand; for C, volume at 5,000 rows and the runner with two servers; for D, a browser pass, `npm run test:db` and query timings at volume.


### 28 Meta Lead Ads Integration
- Settings → Integrations: connect Facebook (Facebook Login for Business), choose Pages and lead forms, per-form source, assignee and field mapping; leadgen webhook with signature check; fetch missed leads; dedupe on the Meta lead id; tokens stored encrypted (developer decision, 2026-12-24)
- Parts: A connect, Pages and forms, intake, public legal pages (built 2026-12-24); B fetch missed leads, 6-hourly health check, "From Facebook form" line on the lead (not started). Plan: `context/plans/28-meta-lead-ads.md`.
- [~] In progress (2026-12-24): Part A is built, verified and reviewed, and browser-tested by the developer (2026-12-26, "I tested, all work"; developer decision, 2026-12-26; no per-item results reported), but not tested with a real Meta app. Part B is not started. Records: `progress-tracker.md` (2026-12-24 Feature 28 Part A entry; 2026-12-26 sign-off). Not verified: a real Facebook connect, real webhook deliveries, and the legal text approved by the firm.

### 28d User profile
- Profile page `/profile` with a picture, an email signature, read-only work details and the password. Admins with USERS edit change another person's picture and signature in Settings > Users. Pictures show across the app; the signature is added under the sender's own words in quotation, proforma, tax invoice and document emails.
- Plan: `context/plans/28d-user-profile.md`. The developer answered all questions "all recommended" (2026-12-25). The plan 9.2 Known-conflicts rows are for the orchestrator to add to `CLAUDE.md`.
- [x] Done (2026-12-25): browser-tested by the developer ("those things works"; developer decision, 2026-12-25; no per-item results reported). Built, validated and reviewed. Records: `progress-tracker.md` (2026-12-25 Feature 28d entry and its sign-off note). Not verified: plan 7.2 and 7.3 tests (deferred to the combined test pass under the lean testing rule), real sent emails with the signature, the reviewer's re-check of the review fixes, `npm run test:db`.

### 28c Real-time notifications
- Plan: `context/plans/28c-realtime-notifications.md`. The developer answered all section 9 questions "all recommended" (developer, 2026-12-25). Built after 28d and 28e, before 28 Part B and 28f. Deploy after 28c.
- [x] Done (2026-12-26): browser-tested by the developer ("I tested, all work"; developer decision, 2026-12-26; no per-item results reported). Built, validated and reviewed on 2026-12-25. Records: `progress-tracker.md` (2026-12-25 Feature 28c entry; 2026-12-26 sign-off). Not deployed: production does not yet run commit `a33713c` (on 2026-12-26 `/sw.js`, `/manifest.webmanifest` and `/socket.io` return 404 there). Not verified: NPM WebSockets support on the VPS API host; production VAPID keys.

### 28e Admin password reset
- From Settings > Users, an admin sends a reset link or sets a password for a user, with a Generate button. Modelled on vistahr's EmployeeAccountActions: "Send reset link" and "Set password". Developer answers (2026-12-25): no forced change at next sign-in; only Super Admin and Admin by default, through a permission, never by role name in code.
- Plan: `context/plans/28e-admin-password-reset.md`. The developer answered the seven open questions "all recommended" (2026-12-25). That confirms admins may now set passwords, which reverses the architecture rule "admins never type passwords".
- [x] Done (2026-12-26): browser-tested by the developer ("I tested, all work"; developer decision, 2026-12-26; no per-item results reported). Built, validated and reviewed on 2026-12-25. Records: `progress-tracker.md` (2026-12-25 Feature 28e entry; 2026-12-26 sign-off). Not verified: a real email send (the reset and notice emails), plan 7.2 and 7.3 tests, `npm run test:db`, the reviewer's re-check of the fixes.

### 28f Grouped settings
- The `/settings` overview shows grouped cards instead of tabs. Each card has an icon and a one-line description. A page opened from a card shows a "Back to settings" button. Five groups, chosen by the developer (2026-12-25):
  - Company & people: Company profile, Users, Teams, Roles & permissions
  - Sales: Lead sources, Tags, Pipelines, Follow-ups
  - Catalog & billing: Services, Packages, Currencies, Quotations, Quotation templates, Proformas
  - Automation & integrations: Reminders, Integrations
  - Data & security: Imports, Audit log
- Requested 2026-12-25. Built next, before 28 Part B (developer decision, 2026-12-26). Plan: `context/plans/28f-grouped-settings.md`.
- [x] Done (2026-12-26): browser-tested by the developer ("all works"; no per-item results reported). Built, validated and reviewed. Records: `progress-tracker.md` (2026-12-26 Feature 28f entry). Developer decision 2026-12-26: the `/settings/pipelines` card is "Deal stages". Not verified: per-item browser results (390 px, dark view, keyboard, the Meta connect round trip); the plan 5.2 role table against the seed.

### 29 WhatsApp Inbox (WATI-like, in parts)
- Shared inbox linked to leads and contacts, assignment, delivery/read status; approved templates; broadcasts with opt-out; automation. Uses the firm's existing WhatsApp Business API number, moved from Frappe CRM to this app (developer decision, 2026-12-24)
- Approved by the developer on 2026-12-24. Not started; no plan file yet.
- [ ] Done

### 30 Hardening
- Auth rate limiting, security headers, backups, role e2e smoke tests, accessibility pass, deployment notes
- [ ] Done
