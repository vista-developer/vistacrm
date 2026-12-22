# Progress Tracker

Newest entries first. Each entry: date, what changed, validation performed (tests, TypeScript, lint, builds, manual checks), and anything not verified.

## 2026-12-16 · Feature 10 Leads

- Completed the Leads list and detail routes and linked the existing filters, form, reassignment and History. The detail page brings contact actions, status, needs and form answers, notes and files together. Mobile uses a separate action bar above the bottom navigation.
- Server modules cover scoped lead CRUD, duplicate checks, source options, ownership, notes, and private attachments. Accounts, Contacts and Leads use the same tag link writer. Undo uses a lead version in the optional `If-Match` header, checked under the row lock.
- Client TypeScript, lint and production build passed. The production build used a temporary copy with a synthetic API URL to avoid environment files. Server TypeScript, lint and build passed. All 143 unit tests passed across 27 suites.
- The built server booted on an ephemeral loopback port with synthetic configuration. Health returned 200 and all 17 feature routes returned 401 without a session. CORS allowed `If-Match` and exposed the download disposition header. The Multer size error passed through the exception filter as JSON 413. The server was closed after this check.
- Lead History now opens in the Activity tab beside Overview. The scroll area groups entries by date and fetches older entries automatically.
- The developer tested lead CRUD in the browser, reported it working, and approved closing feature 10. Individual results for the rest of the plan 10 checklist were not reported. The combined database and concurrency checks remain pending.
- Reviewed with feature 11 (invariant-reviewer, one pass on 10 and 11): no blockers, 1 should-fix and 8 notes, all fixed.
- Board view added on 2026-12-16 at the developer's request (plan 10 section 10): a List and Board toggle (URL `layout=board|list`, remembered in `vista.leads.layout`), drag to change status with Undo, a reason dialog for Unqualified, and no drop on Converted. The orchestrator's reading found and fixed three problems: timers that could drop a newer move, Undo leaving the card in the wrong column, and saving the reason dialog cancelling the move just saved. Client `tsc`, lint and build passed after the last fix.
- Board review and test: invariant-reviewer ran on the board with feature 12 on 2026-12-16 (no blockers; 4 should-fix and 1 nit, all fixed; see feature 12). The developer replied that they had tested the leads board and Deal stages, with no per-item results.
- NOT verified for the board: a browser check by the orchestrator; a reviewer re-check of the fixes. NOT verified for lead files: an upload of exactly 10 MB.

## 2026-12-15 · Ownership and reassignment

- Companies and Contacts support single and bulk ownership changes, including archived records. A company can move with its visible contacts owned by the same previous owner. Settings > Users supports batch handover and optional handover after deactivation.
- Companies and Contacts have a scoped History tab. Changes to companies, contacts, roles, users, teams and password resets append audit rows inside the same transactions. The assignee and their role are locked while eligibility is checked and ownership changes.
- Server and client builds and lint passed. Server unit suite passed (104 tests). The HTTP health smoke passed with Node VM modules enabled.
- Prisma migration status reported all 12 migrations applied. A rollback check on the development database covered assignee eligibility, permission denial, partial moves, stale owners, archived contacts, other contacts left with their owner, history field values and visibility, handover, and rejection of audit row edits and deletion. The truncation trigger was checked in the catalog. The temporary tenant was absent after rollback.
- The Companies and Contacts screens use **Assigned to** for the person responsible, **Reassign** for the action, and **Assign to** in the picker.
- 2026-12-16: marked done on the developer's decision, after an orchestrator check of the Codex build. The orchestrator read the ownership and audit modules, the changed parts of the accounts, contacts, users, teams, roles and password reset services, and the selection, reassign, hand-over, deactivate and History screens. No blockers. Re-run results: server `tsc` exit 0, lint clean, build OK, `npm test` 104 of 104 (18 suites), 12 migrations applied; client `tsc` exit 0, lint clean, build OK. The built server starts, and all six new routes return 401 without a login.
- Leftover, resolved in feature 09: `server/src/common/authorization/can-reassign.ts` was not used (accounts and contacts compute `actions.reassign` inline) and was deleted in 09.
- NOT verified: the manual test list in plan 08 section 7 (no results reported); a separate invariant-reviewer pass; `npm run test:db`; concurrent request races; password reset and admin audit flows through the browser.

## Template

```
## YYYY-MM-DD - Short title

- What was built/changed and which files/modules it touched.
- Decisions made and why (only non-obvious ones).
- Validation: tests run, typecheck/lint/build results, manual checks. State explicitly what was NOT verified.
```

## 2026-12-22 - Feature 21: Onboarding & Engagements

- Built the step from an accepted quotation to a set-up client (plan `context/plans/21-onboarding-and-engagements.md`). Quotation accepted, then the deal goes to Awaiting Payment; the onboarding wizard (Company, Billing read-only, Services, Review) creates the Engagement (PENDING) and its first BillingCycle. The Billing step is read-only: amounts, currency, VAT and interval come from the accepted quotation through `POST /deals/:dealId/engagement { startDate, endDate?, billingContactIds, services }`. Setting up a client never makes a bill; a first-payment proforma joins the first period when currency and total match. Blockers: NO_ACCEPTED_QUOTATION, ALREADY_SET_UP, DEAL_LOST, DEAL_ARCHIVED, COMPANY_ARCHIVED, NO_CONTACT_ACCESS.
- Server: `server/prisma/schema.prisma` (Engagement, BillingCycle, ClientService, ProformaInvoice.billingCycleId, AuditEntity.ENGAGEMENT), migrations `20261223120000_add_engagement_enums` and `20261223120100_add_engagements` (CHECKs `Engagement_currency` and `BillingCycle_currency`), `server/prisma/seed/seed-dev-engagements.ts` (dev only). Modules: `server/src/billing/` (engagements controller, service, rules, views, guards service, DTOs), `server/src/clients/`, `server/src/client-services/`, `server/src/sales-documents/period.ts` and `first-cycle.registry.ts`, `server/src/deals/deal-close-guard.registry.ts` (LOST, ARCHIVE, MOVE_COMPANY), `server/src/accounts/account-archive-guard.registry.ts`. Client: `/clients` and `/clients/[id]` (Overview and Engagement tabs), the nav entry, `client/src/store/api/billingApi.ts`, `client/src/store/api/clientsApi.ts`, `client/src/lib/engagements.ts`, and the `client/src/components/billing/` and `client/src/components/clients/` folders. The full file list was not supplied; this list is partial.
- Decisions (developer, 2026-12-22, plan section 9; CLAUDE.md Known-conflicts rows): the onboarding flow and endpoint shape above; no `ownerId` on Engagement (it follows the deal owner); the first period's dates may move while nothing is paid, even after its proforma was sent (a first-payment proforma prints no dates); `/clients` also lists companies with a set-up, shown as "Waiting for first payment"; no event on onboarding (feature 23 plans reminders from a change feed); `ClientService` carries both `engagementId` and an `accountId` copy, and `assigneeId` is optional until feature 24; `BillingCycle.periodEnd` is null for one-time work.
- Review fixes (invariant-reviewer, one pass, no blockers): MOVE_COMPANY guard added; Change setup is refused for edit-only roles (the service requires create or edit); `firstProformaDiffers` is shown to all viewers; the deal card cache is invalidated after quotation, proforma and deal actions; Set up client is hidden without contact access (NO_CONTACT_ACCESS); TRN search is case-insensitive. Also fixed: solid status badges, a `nativeButton` fix, and the deal page tabs scroll sideways on phones (not the page), as on the company page.
- Validation:
  - Server: `tsc` and eslint clean. `npm test` 1,737 passing (two parts: 614 and 1,123).
  - Client: `tsc`, lint and `npm run build` clean.
  - Rolled-back API scenarios on the dev DB, all correct: role gates; 400 on an amount in the body; 409 on a second setup; 412 and 428 on version checks; a proforma joins the period before or after setup; cancel unlinks; archive, lost and move-company refused with a setup; dates locked after paid.
  - Browser checks on desktop and at 360 px (phone): passed.
  - Migrations applied to the dev DB as above.
- Open items (left as is):
  - "Open client" on the deal card can lead to "Client not found" for someone who sees the deal but not the company (reviewer note; left as is).
  - Handed to feature 22: a paid first proforma does not yet mark the cycle paid, the client Active or the deal Won.
  - Seen in testing: the deal can say Monthly while its accepted quotation is one-time; no warning yet (consider in 22).
- Status: `[x]` in `build-plan.md`.
- NOT verified: `npm run test:db` for the engagement suites; the dev seed `seed-dev-engagements.ts` (not run); the developer's manual test (none reported); the real-data behaviour of the first-proforma join beyond the rolled-back runs; the reviewer's check of the fixes (not stated in the record).

## 2026-12-22 - Feature 20: Proforma invoices (closed after the Part B re-review)

- Feature 20 (proforma invoices, Parts A and B) is marked `[x]` in `build-plan.md`. Part B (`dd61f71`) was re-reviewed by invariant-reviewer: no blockers.
- Follow-up fixes made after the re-review, committed together with feature 21: when a send succeeds but the read after the commit fails, the server answers "The quotation/proforma was sent, but this page could not be refreshed. Reload the page" (MSG_SENT_RELOAD) and logs a safe warning; the first-proforma registry kick logs a warning instead of an empty catch; AutoProforma lookups use `findFirst` with `companyId`.
- Validation: server build check passed (as reported). The tests and client checks are those of the combined tree in the Feature 21 entry above (server `npm test` 1,737 passing; client `tsc`, lint and build clean). These were run on the combined tree, not separately on feature 20.
- Open item kept: migration `20261223090000_drop_quotation_allow_payment` (B2) deferred. Lock-order nit left as is (no deadlock possible).
- NOT verified: a separate re-review of the follow-up fixes (not stated in the record); real Stripe and real SMTP for Part B (not tested by the orchestrator, as in the Part B entry below).
- Status: `[x]` in `build-plan.md`.

## 2026-12-22 - Feature 20 Part B: Proforma links, Stripe payment and automatic first proforma

- Built Part B of proforma invoices (plan `context/plans/20-proforma-invoices.md`, sections 3.3 and 5.8 to 5.14). Migration `20261222150000_add_proforma_links_and_payments` (B1: additive or loosening only, applied). Server: the `AutoProforma` job (its row is inserted in the accepting transaction and the job is kicked after the commit; timer first run after 20 s, then every 60 s; lease 10 minutes; 5 attempts; retries after 1, 5, 15 and 60 minutes; the email goes out at most once; bell `PROFORMA_ATTENTION` with staff reasons); proforma links (`POST`, `PATCH` and `DELETE /proformas/:id/link`); the public `/p` API (`GET /public/proforma`, `GET /public/proforma/document`, `GET /public/proforma/pdf`, `POST /public/proforma/checkout`, header `X-Proforma-Token`); `POST /public/quotation/proforma`. Removed: `PATCH /quotations/:id/link` and `POST /public/quotation/checkout`. A first payment is grouped across all first-payment proformas and the quotation, so it cannot be charged twice; stray money is flagged `DUPLICATE` or `DEAL_CLOSED`. Cancel and mark paid close an open Stripe page first.
- Client files (confirmed present in the tree on 2026-12-22): `client/src/components/public-proforma/` (`PublicProformaView`, `PayPanel`, `BankDetails`, `CopyButton`, `ProformaSummary`, `ProformaDocumentFrame`, `ProformaPaymentReturn`); `client/src/components/public/` (`PublicDocumentFrame`, `PublicNotice`, `SellerContact`); `client/src/components/public-quotation/ProformaStep.tsx` and `QuotationPaymentReturn.tsx`; `client/src/components/proformas/` (`AutoProformaNotice`, `ProformaOnlineSection`, `ProformaLinkDialog`); `client/src/components/quotations/QuotationProformaBlock.tsx`; `client/src/hooks/usePollWhileVisible.ts`; `client/src/lib/link-token.ts`, `client/src/lib/proforma-token.ts`; `client/src/app/(public)/p/` and `client/src/app/(public)/q/return/`; `client/src/components/settings/company/CompanyBankForm.tsx`. Server: `server/src/document-html/colors.ts` (`readableOn`). The full file list was not supplied; this list is partial.
- Decisions:
  - Developer decision, 2026-12-21 (plan 20 D4): the quotation link is for reading, accepting and signing only. After an online acceptance the system creates the first proforma and emails it (PDF, bank details, online payment link), and the accepted page shows Pay now. A staff-recorded acceptance makes nothing automatically: Create proforma, then Send. Later months are made by hand. Card payments become Paid by themselves; an Admin marks bank transfers. Quotation payments already made stay valid.
  - Same-day changes after the developer's testing (2026-12-22): bank details gained an optional Account number and Branch (settings form, PDF, `/p` with Copy; older saved details and already-issued proformas still read). The proforma PDF heading "How to pay" is now "Bank details" (it stays "How to pay" when no bank details are saved). Text on brand-colour backgrounds is white whenever white has at least 3:1 contrast (`readableOn`). The pinned quotation HTML hash was updated; only `--on-primary` and `--on-accent` changed, verified.
  - Send fix for P2028 timeouts on the remote dev DB (about 200 ms per query; the final send step was 49 queries, 9.8 s against a 10 s limit): the quotation detail is read after the save commits (6.2 s measured); a committed send is never undone afterwards (before, an email could go out and the quotation fall back to draft); `DEFAULT_TX_OPTIONS` and `BULK_TX_OPTIONS` timeout raised to 30 s.
  - The 2026-12-21 Part B entry below said the quotation's link pays the first period. That is superseded by D4 (the payment link goes with the proforma).
  - Deferred cleanup: migration B2 `20261223090000_drop_quotation_allow_payment` and deletion of `/q/return`, only when every server runs Part B and no quotation checkout is OPEN (see `build-plan.md`, feature 20).
- Validation:
  - Server: 1,686 tests pass (127 suites); `tsc` and eslint clean. The server `npm run build` was not reported.
  - Client: `tsc` and eslint clean. The production build passed earlier on Part B; it was not rerun after the last changes.
  - Migration B1 applied. Rolled-back assertion run: 39 of 40 passed; the one miss was a wrong test expectation. Row counts unchanged.
  - Scenario runs on rolled-back dev-DB data, all correct: accept, then the automatic proforma, then one email; `/p` data, document and PDF; mixed tokens give 404; Stripe checkout with a fake gateway and a signed webhook gives Paid everywhere; cancel, mark paid and a second payment are refused; late money is flagged; mail server down gives a retry and one send; an unclear delivery is never resent and staff are told; two workers give one email; a staff acceptance makes nothing automatic; role access: Admin and Sales 200, Manager 404, Service staff 403.
  - Browser: phone at 360 px for `/q` and `/p`; desktop `/p`; staff pages. The phone document frame fits at 390 px with pixel ratio 1 and 3.
  - Manual: the developer tested the automatic proforma and the payment in the browser. No per-item results were reported, so none are claimed.
  - Review: one invariant-reviewer pass: 1 blocker (a client's email could reach the log through a raw mail error), 6 should-fix and 10 nits. All were fixed with specs. The fixes were not re-reviewed.
  - Status: `[~]` in `build-plan.md`, not `[x]`. The reviewer reported a blocker, and the fixes have not been re-reviewed. The server `npm run build` was also not reported.
  - NOT verified: real Stripe and real SMTP for Part B (not tested by the orchestrator); the staff link create, replace and turn-off buttons (not clicked in a browser). The developer saw the public document squeezed to about a third of the width in the Chrome DevTools iPhone preview. It was not reproduced in headless Chrome; it is believed to be a DevTools emulation issue with sandboxed frames, unconfirmed on a real phone. A send still takes about 20 s on the remote dev DB. Migration B2 is deferred. Quotations accepted before Part B need a proforma made by staff. An accepted quotation with a paid payment cannot be deleted (`OnlinePayment` and `AuditLog` are protected by triggers, by design). Not run: `npm run test:db` for Part B; the re-review of the fixes.
- Status: `[~]` in `build-plan.md`. Records: this entry.

## 2026-12-21 - Feature 20 Part A: Proforma invoices

- Built proforma invoices on deals and quotations (plan `context/plans/20-proforma-invoices.md`). Commit `be0142f`. Covers the proforma document, its own numbering (Settings > Proformas), the PDF, send and resend (both with the same PDF), mark as paid by hand, later periods, overlap refusal, cancel and remake. Migrations `20261222090000_add_proforma_enums` and `20261222090100_add_proforma_invoices`. Server: `server/src/proformas/` (module, controller, service, send, document and view services, period, status, lock and content helpers, DTOs, specs). Client: `client/src/components/proformas/`, `client/src/components/settings/proformas/`, `client/src/app/(protected)/proformas/` (list and `[id]`), `client/src/store/api/proformasApi.ts`, `client/src/lib/proformas.ts`, the deal's Proformas tab and the Create proforma button on the quotation page. The full file list was not supplied; this list is partial.
- Decisions:
  - Part A must not go live without Part B (online link, Stripe payment on the proforma, automatic first proforma after online acceptance).
  - After an action, the server's answer goes straight into the RTK Query cache (`showSaved` in `client/src/store/api/proformasApi.ts`), so the status changes at once.
- Validation:
  - Migrations `20261222090000_add_proforma_enums` and `20261222090100_add_proforma_invoices` applied to the dev DB; no drift.
  - Server: 1556 unit tests pass; `tsc` and eslint clean.
  - Client: `tsc` and eslint clean. The build passed before the last two small client changes and was not rerun after them.
  - invariant-reviewer, one pass: no blockers; 5 should-fix and 6 nits. All fixed except the quotation header's missing "unsaved changes" guard. The fixes were not re-reviewed.
  - API run on the dev DB in a rolled-back transaction, rerun after the fixes: locked first payment lines; a second first payment refused; a stale edit gives 412; send and resend with the same PDF; paid by hand (Admin allowed, Sales 403); later periods; overlap refused; cancel and remake; scope per role; a mail failure leaves the draft.
  - Browser run, rolled back: create; draft; send; Due; mark as paid; list; deal tab; both settings pages; list at 390 px. The console was clean. Cancel, a later month and clear-paid were not clicked in the browser.
  - Manual: the developer said "commit". Their own manual test is not reported, so no per-item results are claimed.
  - NOT verified or not reported: the quotation header "unsaved changes" guard (missing, see open items); the reviewer's check of the fixes; the client build after the last two changes; `npm run test:db`; the server `npm run build`; cancel, later month and clear-paid in the browser; the developer's manual test.
- Open items:
  - Part A is not live until Part B is done.
  - Part B is in progress. Its plan and checks are in `context/plans/20-proforma-invoices.md`.
- Status: `[~]` in `build-plan.md` (feature 20 stays in progress until Part B is done). Records: this entry.
- Note: the working tree also holds `server/prisma/migrations/20261222150000_add_proforma_links_and_payments`. It is not part of this record and was not checked.

## 2026-12-21 - Feature 19b Part B: Stripe payment

- Built the payment of an accepted quotation through Stripe hosted Checkout, started from our own quotation page (plan `context/plans/19b-online-quotation-and-payment.md`). Commit `6bb3c10`. Migration `20261221150000_add_online_payments` (`OnlinePayment`: one row per payment attempt on a quotation). Server: `server/src/online-payments/` (module, service, Stripe gateway, webhook controller, settlement, reconcile service, views and the minor-unit helper). Client: `client/src/components/public-quotation/PayPanel.tsx`, `usePaymentCheck.ts`, `client/src/components/quotations/PaymentStatusBadge.tsx`, `OnlinePaymentList.tsx`, and the payment part of the quotation online section. The payment return page `/q/return` is part of this build. The full file list was not supplied; this list is partial.
- Decisions:
  - The quotation's link pays the first billing period only. Later periods go through proforma invoices (feature 20). No Stripe subscription (developer, 2026-12-21). Superseded on 2026-12-22 by plan 20 D4: the payment link goes with the proforma, and quotations take no new payments.
  - The browser never says a payment is done. It only sends the client to the Checkout page; the signed webhook settles the payment, and the page polls the server for up to 60 seconds after the return.
  - Starting a payment while one is open reuses that checkout, so there is one payable checkout (the reviewer's blocker below). Switching payments off closes an open checkout, including one that is still being opened.
  - A deal stays in Awaiting Payment after a payment. This is by design: moving it to Won comes with features 21 and 22.
- Validation:
  - Server: `tsc` clean, eslint clean, `npm test` 1516 of 1516 (102 suites). `npm run build` was not run, because it would wipe `dist` under the dev server. `tsc -p tsconfig.build.json` clean.
  - Client: `tsc --noEmit` clean, eslint clean. `npm run build` passed before the last small client fixes; it was not run again after them.
  - Migration `20261221150000_add_online_payments` applied. 49 of 49 constraint, index and trigger checks passed in a rolled-back run.
  - Orchestrator's rolled-back browser and API run, with a fake gateway and real webhook signature checks: pay; Back; cancel; session reuse; two starts at once give one checkout; tampered and unsigned events give 400; foreign events are ignored; duplicate events; the Paid page; the notification; the audit row; the deal stays in Awaiting Payment; Stripe down gives 502, then a retry works; switching payments off closes the checkout, including while it is being opened; late money after expiry; the processing state; a missed webhook settled by the timer; an amount mismatch is flagged; Service staff get 403. Staff screens were checked in the first run and not rerun after the final fixes.
  - Manual: the developer tested a payment with a real Stripe sandbox. An AED 1,800.00 test payment was recorded as Paid on the quotation, and the developer reported that it worked. No per-item results were reported. The developer also asked why the deal status did not change after payment; the answer is the Awaiting Payment decision above.
  - Invariant-reviewer, one pass: 1 blocker (two parallel starts could leave two payable checkouts), 6 should-fix and 5 nits. All were fixed. The fixes were not re-reviewed by the reviewer; the orchestrator read the blocker fix.
  - NOT verified: real concurrency on two database connections; two servers; live keys; a real bank-delayed payment method; `npm run test:db` for payments; the `replace` link path spec; the server `npm run build`; the client build after the last fixes; the reviewer's check of the fixes.
- Known, not fixed:
  - Refunds are made in the Stripe dashboard and do not show in the app.
  - A paid quotation with an issue (for example, a wrong amount) keeps the Paid badge. The detail page shows the warning.
  - Won (features 21 and 22) must pick up only PAID, live, issue-free `OnlinePayment` rows.
- Go-live, before a real client pays: a live restricted key with Checkout Sessions write; a live webhook endpoint with the three events and its secret; `NODE_ENV=production`; and the Part A go-live list (`LINK_SECRET` of 32 characters or more, `TRUST_PROXY_HOPS` correct, HTTPS on the app and the API, the firm's lawyer agrees to the acceptance sentence).
- Status: `[x]` in `build-plan.md`. Later on 2026-12-21 a second reviewer pass confirmed every finding closed, and the server compile and client build passed (commit `c02a695`).

## 2026-12-21 - Feature 19b Part A: Online quotation link and e-signature

- Built the customer side of a quotation (plan `context/plans/19b-online-quotation-and-payment.md`, sections 3 to 6). Commit `00ef454`. Migration `20261221090000_add_quotation_links_and_signatures`: `QuotationLink`, `QuotationSignature`, `QuotationSignedFile`, `Quotation.decidedVia`, nullable `DealStageHistory.changedById`, and the raw SQL checks, the one-active-link index and the signature freeze trigger. Server: the quotations online part (`server/src/quotations/online/`: link token, public state, stroke parsing, link service, public service and controller, signed copies), `quotation-decision.ts` shared by staff and online acceptance, `PublicThrottlerGuard`, notifications and audit rows. Client: `client/src/app/(public)/` (layout and `/q` page), `client/src/components/public-quotation/` (`PublicNotice`, `SignaturePad`, `QuotationDocumentFrame`), `client/src/components/quotations/` (`SignedCopyField`, `QuotationLinkDialog`, the online section and accept dialog changes), `client/src/hooks/useSignedCopyUpload.ts`, `client/src/hooks/useMinWidth.ts`, `client/src/lib/quotation-token.ts`, `client/src/store/api/publicQuotationApi.ts`, `client/next.config.ts` (page headers for `/q`). The full file list was not supplied; this list is partial.
- Decisions (developer, 2026-12-21, plan section 9): Q1, Q2, Q3, Q5, Q6 and Q7 as recommended. Q4: later periods are paid through proforma invoices with their own link, built after 19b. Stripe (Part B) is the payment gateway and the link goes out with the quotation. These answers are in the plan, not in this list.
- Decisions in the build (from the plan): the link token is derived from the link id and `LINK_SECRET` and is never stored, so Copy link works and a backup opens no link; the token travels only in the `X-Quotation-Token` header and in the address fragment on the page, never in a path, query or body; the sent PDF never changes and the quotation document carries no link or button; an online acceptance has no user, so `decidedVia` is `ONLINE` and the stage history shows the client, not a person.
- Validation:
  - Server: `tsc` 0 errors, eslint clean, `npm test` 1406 of 1406 (93 suites).
  - Client: `tsc` clean, eslint clean. `npm run build` passed earlier in Part A; it was not rerun for this record.
  - Migration `20261221090000_add_quotation_links_and_signatures` applied; 35 of 35 constraint checks passed in a rolled-back run.
  - Orchestrator's rolled-back browser and API run: sign on a phone layout; Accepted, ONLINE and Awaiting Payment; the notification; the audit row; a second accept gives 409; a forged token gives 404; the signed PDF is made once; the sent PDF is unchanged; a replaced or turned-off link gives 404; an older version shows "replaced"; signed copy upload and download; throttling gives 429.
  - invariant-reviewer, one pass: no blockers; 1 should-fix and 2 nits, all fixed. The fixes were not re-reviewed.
  - Not reviewed: the document footer (contact details in three columns from the company settings; a second phone field in Settings > Company; the centred page number above the details) and the customer page's document styles (A4 design with a cover on computers, a phone layout below 810 px).
  - Manual: the developer tested the screens in the browser and replied "commit and start Stripe" (2026-12-21). No per-item results were reported, so none are claimed.
  - Database suites (`npm run test:db`): `quotation-templates` had 6 failures and `quotations` had 5. All were outdated expectations or the slow remote database hitting the transaction time limit. They were corrected; each passes when rerun on its own. The full suite was not rerun in one go.
  - NOT verified: real SMTP; real concurrency; a real phone; the opt-in Chromium spec (`test:pdf`); the full `npm run test:db` in one run; the reviewer's check of the fixes; the late footer and page-style changes.
- Open items:
  - Go-live list for 19b, before a real client uses the link: `LINK_SECRET` set to 32 characters or more in production; `TRUST_PROXY_HOPS` correct (otherwise the IP recorded in a signature is wrong and all clients share one rate limit); HTTPS on both the app and the API address; the firm's lawyer agrees to the acceptance sentence.
  - Part B (Stripe) is in progress. Its checks and test plan are in the plan, sections 5.7 and 7.
- Status: `[~]` in `build-plan.md` (19b stays in progress until Part B is done). Records: this entry.

## 2026-12-20 - Feature 19a: Quotation Templates

- Built quotation templates (plan `context/plans/19a-quotation-templates.md`). Settings > Quotation templates: the list and the editor, a block editor for the text, the section list, brand colours, the brand image library and a PDF preview. The number-format settings. Template choice at create, overrides on a draft, and Change template. The snapshot is frozen at send, and the HTML is stored next to the PDF. A ChromiumPool. `document-html` with a strict CSP and no scripts or remote URLs. The company logo moved into BrandImage. `additionalPhones` on the company profile. The quotation numbering code moved to `server/src/common/numbering.ts`. Migrations `20261219120000_add_quotation_templates` and `20261219120100_move_logo_and_convert_drafts`; the 2 existing dev drafts were converted. The full file list was not supplied; this list is partial. Client files: `client/src/components/documents/`, `client/src/components/settings/quotation-templates/`, `client/src/components/quotations/` (including `CreateQuotationDialog`, `ChangeTemplateDialog`, `QuotationDocumentFields`), and `client/src/hooks/useBrandImageUpload.ts`.
- Decisions (developer, 2026-12-19):
  - Templates are rendered as HTML by headless Chromium through puppeteer. pdfkit is removed. puppeteer is added to the approved list.
  - The work is split into 19a templates and 19b online link and e-signature.
  - Numbering uses one shared yearly counter with a configurable pattern, for example `{PREFIX}/{YYYY}/{MM}/{SEQ}`, so the firm can continue at `VAT/2026/12/204`.
  - Two standard templates are seeded with the text of the firm's two Word quotations: "Accounting, VAT and Corporate Tax" (the default) and "AML Compliance". Typos are fixed, client-specific values are turned into placeholders, and two AML wordings are generalised ("such as yours", "specific to your industry").
  - Brand colours are #1E9E4F and #0B3D5C, sampled by eye and to be confirmed by the firm.
  - For 19b (recorded now, not built): e-signature is a typed name plus a drawn signature, and the payment link is manual and shown after acceptance.
- Review (one invariant-reviewer pass): no blockers; 5 should-fix and 7 nits. Fixed: a pool timeout no longer drops the shared browser; the namespaced lock `${companyId}:quotation-templates`, where template create takes the lock and quotation create is unlocked once templates exist; `BrandingService.lockLogoWithin`; null-to-400 on the template PATCH; dead code removed; numbering moved to common; duplicate locks its images; the orphaned logo cleanup; a missing font drops the @font-face rule; the make-default cache; the colour constant. The fixes were not re-reviewed.
- Validation (2026-12-20):
  - Server: `tsc --noEmit` clean; lint clean; build passes; `npm test` 1345 of 1345 (87 suites); `prisma migrate status` up to date.
  - The built server booted, and the new template and brand-image routes returned 401 without a login.
  - Client: `tsc` clean; lint clean; build passes.
  - A real Chromium render of the seeded default template produced a 6-page PDF (cover, About us, scope, responsibilities, terms, costing). The orchestrator checked it by eye; the totals are correct.
  - Manual: none yet. The developer's manual test is pending; no per-item results are claimed.
  - NOT verified: `npm run test:db` for the updated `test/quotations.e2e-spec.ts` and the new `test/quotation-templates.e2e-spec.ts` (both compile, neither run); the opt-in real-Chromium spec `src/pdf/chromium.int-spec.ts` (`test/jest-pdf.json`; there is no npm script for it); a browser or manual test; a real SMTP send; a test for the template-create lock; the review fixes (not re-reviewed).
- Client departures from the frontend report: plain React state forms, not react-hook-form; a hook-based preview (`useTemplatePreview`); image library pages of 12; package names hidden without CATALOG view.
- Open items:
  - The sample footer prints the landline "+97141234567" as "+971 41234567". Check it against the firm's real number.
  - The seeded page breaks leave half-empty pages, which the firm can remove in the editor.
  - The deployment env vars `PUPPETEER_CACHE_DIR`, `PUPPETEER_EXECUTABLE_PATH` and `PDF_CHROMIUM_NO_SANDBOX` are not yet in `server/.env.example`.
  - Status: `[~]` in `build-plan.md`, pending `test:db` and the developer's manual test.

## 2026-12-19 - Feature 19: Quotations

- Built quotations on deals: a Quotations tab on each deal, the editor (catalog services and packages, plus custom lines, with line discounts), totals worked out only by the server, versions (revise; an older sent version becomes Replaced), a PDF (A4, DRAFT mark on drafts), email send with the PDF attached, Mark as sent, accept and reject, an hourly expiry job, and two reminder subjects (expiry and no answer). Routes: `/quotations` and `/quotations/[id]`, Settings > Quotations (`/settings/quotations`) and Settings > Company (`/settings/company`, with the VAT rate and the logo). Migrations `20261219090000_add_quotations`, `20261219090100_add_quotation_reminder_enums`, `20261219090200_add_quotation_reminders` and `20261219100000_tighten_quotation_freeze`. Server: `server/src/quotations/` (module, controller, service, DTOs, the totals, status and number helpers, expiry job, reminder resolvers), `server/src/pdf/` (`PdfService`, shared with proformas later), the settings, deals, contacts, mail, storage and reminders changes, and the dev seed (one draft quotation, numbered through the service code). Client: `client/src/components/quotations/`, `client/src/components/settings/quotations/`, `client/src/components/settings/company/`, `client/src/hooks/useQuotationTotals.ts`, `useInstantDay.ts`, `useUnsavedChangesGuard.ts`, `client/src/store/api/quotationsApi.ts`, and the `lib/` and type changes. The full file list was not supplied; this list is partial.
- Decisions (developer, 2026-12-19):
  - Numbering is `QT-2026-0001`. The prefix is editable, the counter resets each year, and the number is given when the quotation is created.
  - The PDF has a text header plus a logo uploaded on Settings > Company. The logo is PNG or JPEG, up to 1 MB.
  - Accepting a quotation moves the deal to Awaiting Payment in the same transaction, through `DealsService`.
  - One billing period per quotation.
  - Plan departures accepted: a sixth status, `SUPERSEDED` (shown as Replaced); quotations follow their deal's owner.
  - Changing the logo and the VAT rate needs `SETTINGS.configure`, which is Super Admin only by default.
  - These are recorded in the `CLAUDE.md` Known conflicts table.
- Build fixes made during the build:
  - A zero quantity returned 500. It now returns 400.
  - `/settings/quotations` used SETTINGS configure. It now uses QUOTATIONS configure, so Admin can use it.
  - A 403 on resend was seen once in an early DB run and not reproduced. The likely cause is a PATCH re-adding a catalog line without `CATALOG.view`. A unit test now covers keeping existing catalog lines.
  - The server `npm test` script now runs jest with `node --experimental-vm-modules`, because pdfkit's dependencies are ESM-only.
- Review (one invariant-reviewer pass): no blockers; 3 should-fix and 6 nits. Fixed: the mail log leaked a second recipient's local part; a send retry after a failed send always got 412 (the client now invalidates the quotation on error, the dialogs read the live `updatedAt`, and send step A updates lines in place so line ids survive); the stray JSDoc; draft PDF downloads were not logged; the resend status re-check; the controller style; the trigger gap (sent lines can no longer move to a draft, and creator, company, revisedFrom and decision fields are frozen); the seed now uses `allocateNumberValue`, `quotationTotals`, the VAT setting and `validityDays` in company time. These fixes were not re-reviewed. Left open as a should-fix for the developer: the Noto Sans font files (see Open decisions).
- Validation:
  - Server: `tsc --noEmit` exit 0; lint clean; build passes; `npm test` 1028 of 1028 (76 suites); all on the final run of 2026-12-19.
  - `npm run test:db -- test/quotations.e2e-spec.ts`: 29 of 29.
  - `prisma migrate status`: up to date.
  - Client: `tsc` exit 0; lint clean; `npm run build` passes.
  - The built server booted and the new routes returned 401 without a login. This check ran before the review fixes.
  - Manual: none yet. The developer's manual test is pending; no per-item results are claimed.
  - NOT verified: a manual or browser test; a real SMTP send; frontend tests (the plan asked for none); concurrent creates; the undo-conversion refusal for a deal with a quotation; the catalog delete refusal "on N quotations"; the seed's catalog-line branch (not exercised); the roles DB suite after the `test/helpers/app.ts` change (not re-run); the review fixes (not re-reviewed); the plan 19 section 7 guard and scope list (deferred to the combined test pass by the plan).
- Known departures from the plan (as built, recorded 2026-12-19):
  - The quotation editor uses plain React state, not react-hook-form and zod.
  - The reminder subject labels and hints are hard-coded in `client/src/lib/reminders.ts`; they match the server.
  - Browser Back is not guarded for unsaved changes in the editor. Clicks on in-app links are.
  - `MailMessage.to` joins multiple recipients with commas.
- Status: `[x]` in `build-plan.md`, with the developer's manual test pending.

## 2026-12-19 - Feature 18: Service Catalog & Packages

- Built the service catalog and packages: Settings > Services and Settings > Packages (dense lists, drag to reorder, an Archived section under each), VAT added or included on every catalog price and on every deal, and an optional "Service or package" link on a deal (also in the lead convert dialog). Committed in `95f1405` (2026-12-18). Server: `server/src/catalog/` (service, controller, DTOs, `catalog-prices.ts`, usage registry), `server/src/common/vat.ts` and `vat.spec.ts`, `server/src/common/money.ts`, `server/src/settings/vat.ts`, `server/src/deals/` (`deals.service.ts`, `deal-catalog-link.ts`), `server/prisma/seed/catalog.ts` and `server/prisma/seed/catalog.spec.ts`. Client: `client/src/components/catalog/` (ServiceTable, PackageTable, ServiceFormDialog, PackageFormSheet, PackageServiceLines, CatalogPriceFields, CatalogPrices, VatModeField, VatSplitLine, CatalogItemPicker, CatalogTable, the two management pages), `client/src/hooks/` (useVatPreview, useCatalogReorder, useDealCatalogLink), `client/src/store/api/catalogApi.ts`, `client/src/components/deals/` (DealValueFields, DealFormSheet, DealOverview), `client/src/components/leads/ConvertLeadDialog.tsx`. The full file list was not supplied; this list is partial. Migration names were not supplied; the schema follows plan 18 section 3.
- Decisions (developer, 2026-12-18, plan 18 section 9):
  - VAT is chosen per catalog price and per deal: "VAT added" (the default) or "VAT included". Every split is worked out on the server with `Prisma.Decimal`, half-up, to the currency's decimals. Deals store their split; catalog prices do not.
  - Forecasts and reports must sum `Deal.netAmount`, never `amount` or the total. Nothing sums deal values yet.
  - A deal links to one service or package by reference only. Its name is read from the catalog, so staff cannot rename it on the deal. Picking fills the value, currency, billing period and VAT option from the default price; the link can be cleared, and the price is kept.
  - Only Admin (`CATALOG.edit`) changes default prices. Picking, changing or clearing a deal's link also needs `CATALOG.view`.
  - The `VAT` setting (5.00 by default) is added in 18, with no screen to change it until 19. No "no VAT" option. A deal keeps the rate it was saved with. These were picked in the plan and are not blocking.
  - The `deal.updated` audit row stores the link as `{ kind, id, name }`, so History shows the name. Older rows that stored a "SERVICE:<id>" string keep the "a service" / "a package" fallback and were not migrated. A rename alone is not a change, because the diff compares kind and id.
- Review fixes after the reviewer pass (all fixed, not re-reviewed):
  - Should-fix: the audit change above, and a new seed spec `server/prisma/seed/catalog.spec.ts` (5 tests: the starter list only on an empty company, archived ones counted; the VAT row only when absent).
  - Nits: catalog writes after the lock also filter on `companyId`; `vat.spec.ts` uses `Decimal` instead of `Number`; PAGE_META entries "Services" and "Packages" added; a no-op PATCH on a service or package returns 400 "Change at least one field", and the forms now close without calling the server when only `version` would be sent.
- Validation:
  - Server: `tsc --noEmit` exit 0, lint clean, `npm test` 607 of 607 (59 suites), all after the fixes.
  - Client: `npx tsc --noEmit` exit 0, lint clean, `npm run build` passes, all after the fixes.
  - `npx prisma migrate status`: schema up to date.
  - Manual: the developer tested it in the browser and reported it working (2026-12-19). No per-item results were reported, so none are claimed.
  - Review: one invariant-reviewer pass on the commit (2026-12-19): no blockers; 2 should-fix and 4 nits, all fixed. The fixes were not re-reviewed.
  - NOT verified: `npm run test:db`; e2e; concurrency (two admins, delete against add-to-package, delete against a deal link, reorder against archive); the plan 18 section 7 deferred checks (every route per role, other-tenant ids, database checks, volume at 200 services); the rolled-back dev DB run in plan 18 section 7 (not reported). No spec covers the new deal update-audit path or the no-op 400.
- Open items:
  - Plan 18 section 9 proposed two rows for the `CLAUDE.md` known-conflicts table (VAT on deals and catalog prices; the VAT setting arriving in 18). Not added here, because `CLAUDE.md` is outside this record's files.
  - Not confirmed in this record: the orchestrator's updates to `db-schema.md`, `architecture.md` and `project-overview.md` for the plan 18 conflicts.
  - Feature 18 went through a reviewer pass before the fixes, and the fixes were not re-reviewed.
  - Status: `[x]` in `build-plan.md`.

## 2026-12-18 - Feature 17: Reminder Engine Core

- Built the reminder engine with its first subject, open follow-ups (`FOLLOW_UP_DUE`), and the notifications bell. Migrations `20261218090000_add_reminders_and_notifications` (`ReminderRule`, `ReminderEvent`, `Notification`, the raw SQL checks and indexes, the `REMINDER_RULE` audit entity, the four default rules) and `20261218090100_fix_reminder_rule_timing_nulls` (a CHECK that let NULL times through). Server: `server/src/reminders/` (rules service and controller, DTOs, registry, `reminder-plan.ts`, planner, dispatcher, `channels/in-app.channel.ts` and `channels/email.channel.ts`), `server/src/notifications/` (service, controller, DTOs), `server/src/follow-ups/follow-up-reminders.resolver.ts`, `server/src/main.ts` (`enableShutdownHooks()`). Client: `components/notifications/` (`NotificationBell`, `NotificationList`, `NotificationRow`), `components/settings/reminders/` (`RemindersManagement`, `ReminderRuleRow`, `ReminderRuleDialog`, `DeleteReminderRuleDialog`), `app/(protected)/settings/reminders/page.tsx`, `components/common/SettingRow.tsx` (moved out of the follow-up plan form), `components/layout/AppHeader.tsx` (the bell), `lib/reminders.ts`, `lib/notifications.ts`, `store/api/remindersApi.ts`, `store/api/notificationsApi.ts`. The full file list was not supplied; this list is partial.
- Decisions (developer, 2026-12-18, plan section 9):
  - No Redis and no BullMQ. A database-polled job runs every minute, like the file clean-up job. `bullmq`, `@nestjs/bullmq` and `ioredis` stay installed and unused.
  - Four default rules: 08:30 on the due day (in the app and by email, one message per person); 15 minutes before a follow-up with a time (in the app); 08:30 the next day for follow-ups still open (in the app and by email, one message per person); the manager after 2 days (in the app), switched off.
  - Only the assigned person is reminded by default.
  - The bell is in the header now. Instant delivery waits for the real-time feature.
  - Changing reminders needs `REMINDERS` configure (Admin; Super Admin bypasses it). Managers can view only.
  - A due-day reminder is sent on a day off. Later ones wait for the next working day. The days off are the ones set under Settings > Follow-ups.
  - A reminder email holds the kind of follow-up, its title, its time and the name of the record, and the name only when the person can still open it. No notes, phone numbers or customer email addresses.
  - Developer answer to plan question 2: reminders are customisable under Settings > Reminders (add, edit, switch off, delete; day, any typed time, minutes before, who, in the app and/or by email, one message per person). The default rules are used as the starting set.
  - "You were given a lead, company or follow-up" messages (plan question 8) are not in this feature. They come with the later real-time (WebSocket) notifications feature.
  - A deactivated person's reminders are not sent to their manager; their work is handed over, and the new person gets the reminders.
  - No per-person on or off for reminders yet.
  - Audit actions are `reminderrule.created`, `reminderrule.updated` and `reminderrule.deleted`. The first draft used `reminder_rule.*`, which broke the AuditLog action format CHECK. The rolled-back run found it, the name was changed, and the unit test that had encoded the wrong name was corrected.
  - The settings page header reads "Settings", as on the other settings pages. Kept on purpose after the reviewer's note.
  - `enableShutdownHooks()` is now called in `server/src/main.ts`, which closes the feature 16 open item.
- Validation:
  - Server: `tsc` 0 errors, eslint clean, `npm run build` passes, jest 546 of 546 (52 suites).
  - Client: `npx tsc --noEmit` 0, lint 0, `npm run build` passes.
  - Migrations `20261218090000_add_reminders_and_notifications` and `20261218090100_fix_reminder_rule_timing_nulls` applied to the dev DB.
  - Rolled-back run of the real services on the dev DB, with a fake mailer. Row counts were unchanged afterwards. Planning twice creates no duplicates. A rule's time edit moves only pending events; sent ones stay. A stale version gets 409. A finished follow-up gets nothing. The 15-minutes-before reminder reaches the bell. A grouped morning message gives one email and one in-app message per person. Revalidation skips events whose time no longer fits (`STALE`) and events whose day has passed (`LATE`). Another user cannot mark a notification read (404). An invalid grouped "before its time" rule is refused (400). Audit rows are written without titles.
  - invariant-reviewer, one pass: no blockers. 2 should-fix and the nits were fixed. The should-fix items: a grouped in-app key could drop a later part of a group (now keyed by the group key plus the smallest event key of the set sent); a change of days off left pending reminders stale (now a full re-plan every 6 hours). Nits fixed: rule edits lock with `FOR NO KEY UPDATE`, planning stops on shutdown, and the email has a plain link. The fixes were rerun on the dev DB but not re-reviewed.
  - Manual: the developer tested it in the browser and replied that it is working (2026-12-18). No per-item results were reported, so none are claimed.
  - NOT verified: `npm run test:db`; e2e; real concurrency (two servers taking events at once, a crash between send and the `SENT` write); a real SMTP email sent by the orchestrator; phone layouts; which plan section 7 unit specs were written (not itemised). Only the jest totals above are claimed.
  - Status: `[x]` in `build-plan.md`.
- Open items:
  - A second `CLIENT_URL` provider in `server/src/reminders/reminders.module.ts` (reviewer nit, left open).
  - If the manager reminder is on and someone's manager changes, the new manager gets reminders only after a follow-up changes.
  - An email may arrive twice after a crash at the wrong moment (accepted in plan section 5.4).
  - `bullmq`, `@nestjs/bullmq` and `ioredis` are installed and unused.
  - Not confirmed in this record: the orchestrator's updates to `architecture.md`, `db-schema.md`, `code-standards.md`, `library-docs.md` and `ui-rules.md` for the conflicts in plan section 9.

## 2026-12-17 - Feature 16: Attachments

- Built one Files card on the Overview of every lead, company, contact and deal (`client/src/components/files/`: `RecordFiles`, `RecordFileDrop`, `FileRow`, `UploadRow`, `RenameFileDialog`, `DeleteFileDialog`, `FilePreviewDialog`; `client/src/hooks/useRecordFiles.ts`, `client/src/store/api/attachmentsApi.ts`, `client/src/lib/upload-fetch.ts`, `client/src/lib/download.ts`, `client/src/lib/attachments.ts`, `client/src/components/ui/progress.tsx` from the shadcn CLI). A company's, contact's or deal's card also shows the files of the records that belong to it, each with a link to where it was added. Files can be opened, downloaded, renamed and deleted. Uploads take several files, one after another, with a progress bar, Retry and Cancel; on a phone, Take photo. The note box's paperclip adds files to the record. Server: `server/src/attachments/` (controller, service, access rules, file type check with the macro refusal), `server/src/storage/` (`FileCleanupService`, the clean-up job for leftover content), `server/src/common/authorization/record-links.ts` (the record-link rules, shared with activities). Migration `20261217190000_add_attachments_to_all_records` (raw SQL, with the Prisma change): `Attachment.dealId`, the `Attachment_one_home` check and the `FileCleanup` table. `LeadFiles`, `useLeadFiles` and `leadAttachmentsApi.ts` are removed. The full file list was not supplied; this list is partial.
- Decisions:
  - Files stay in a private folder on our own server (`STORAGE_PATH`), with no S3, and the app runs on one server only (plan 16 section 9, question 1, developer, 2026-12-17). Production set-up is in the go-live list under Open decisions.
  - File names are not written to history or the audit log. History shows the kind ("deleted a PDF"). Every open and download is recorded (questions 2 and 3, developer, 2026-12-17). This changes the lead history from feature 10, which showed names.
  - 100 files per record, 10 MB each (question 5). Service staff cannot upload yet; that waits for feature 24 (question 4).
  - Developer change after the plan: staff cannot delete files, not even their own uploads. Delete needs the Delete permission on the record's module, which only Admin and Super Admin have in the seeded roles. Renaming your own upload stays allowed.
  - Content that is no longer needed is removed by a record written before each upload and before each delete, not by scanning the folder. A file with no row is left alone and is not deleted.
- Validation:
  - Server: `tsc` 0, eslint clean, `npm run build` passes, jest 447 of 447 (47 suites). Spec files found in the tree: `file-type`, `record-links`, `attachment-access`, `file-cleanup` and `local-disk-storage`. The audit spec was not checked.
  - Client: `npx tsc --noEmit` 0, lint 0, `npm run build` passes.
  - Migration `20261217190000_add_attachments_to_all_records` applied to the dev DB.
  - Real services on the dev DB, in rolled-back transactions, with row counts unchanged afterwards: file types and macro files refused; size limits; rights per role and for another tenant; conversion and undo with and without the person's own files; archive; a full disk; a failed transaction; a lost commit answer; the clean-up job; the 100-file limit; paging; no file names or storage keys in audit rows or logs.
  - Browser, headless, with a fake API, at desktop width and at 390 px: upload intact; retry after a 401; progress; cancel; the upload continues on the Activity tab; the drop cover; rename; delete; focus return; image preview; the phone menu.
  - invariant-reviewer, one pass: no blockers; 4 should-fix, all fixed; 12 nits, all code nits fixed except that `enableShutdownHooks()` is not called in `server/src/main.ts`. The docs nits are done in this docs update. The fixes were checked by the runs above but not re-reviewed.
  - Manual: the developer was given the manual test list and replied "commit" (2026-12-17). No per-item results were reported, so none are claimed.
  - NOT verified: `npm run test:db`; e2e; real concurrency; a real client against a real server; a real PDF in preview; a real phone camera, HEIC and iPhone download; which plan section 7 unit specs were written beyond the files named above; the upload of exactly 10 MB.
  - Status: `[x]` in `build-plan.md`.

## 2026-12-17 - Feature 15: Follow-ups

- Built follow-ups as one concept: a `FollowUp` (call, WhatsApp, email, meeting or other; a date, and all day or a time) on a lead, company, contact or deal. It has a card on each record's Overview and a `/follow-ups` list. A new lead marked Attempted to contact or Contacted gets an automatic plan (Day 1 to 5 by default, Saturday and Sunday off, set under Settings > Follow-ups). Finishing a follow-up can log it, set No answer or Reached them on the lead, and plan the next one. `Lead.nextFollowUpAt` feeds the lead header, list sort and filter, and the board card. Convert, undo, archive, reassign and handover carry open follow-ups. `WHATSAPP` is added as an activity type. The permission module stays `TASKS`, labelled "Follow-ups". Migration `20261217170000_add_follow_ups`. Plan: `context/plans/15-follow-ups.md`.
- Client files confirmed to exist: `components/follow-ups/` (`RecordFollowUps`, `FinishFollowUpDialog`, `FollowUpDateBadge`, `FollowUpFilters`, `FollowUpsManagement`, and the dialogs), `components/settings/follow-ups/` (`FollowUpPlanForm`, `FollowUpPlanManagement`), `components/common/ChoiceButtons.tsx`, `components/common/PersonSelect.tsx`, `components/ui/switch.tsx`. The full file list was not supplied; this list is partial.
- Decisions:
  - An automatic plan still starts on a new lead that already has its own follow-up (plan 15 section 9, question 1, built as recommended). The lead then has two open follow-ups, and either can be cancelled.
  - An automatic step belongs to the lead's owner and cannot be given away; reassign the lead instead. Only the current step can be finished or moved, and "Reached them" does not stop the plan. Qualified does.
  - Developer changes after testing: the settings page has no type per step (every step is a call); each setting is a row, with its name and hint on the left and its controls on the right; on `/follow-ups`, Due, Upcoming and Done are a "Show" select in the filter panel, not buttons.
- Validation:
  - Server: `tsc` exit 0, eslint clean, `npm run build` passes, `npm test` 418 of 418 pass (44 suites).
  - Client: `npx tsc --noEmit` exit 0, lint 0, `npm run build` passes.
  - Real services on the dev DB, in rolled-back transactions: start, stop and undo; double finish; days off in all four combinations; a changed next date; hidden records; another tenant; convert and undo; reassign; handover; archive; the settings conflict. Row counts were unchanged afterwards.
  - Browser, with a faked API, at desktop width and at 390 px.
  - invariant-reviewer, one pass: no blockers; 4 should-fix, all fixed (settings 409 wiped edits; a second plan started after finishing the only step; a cancelled step hid a finished plan; permission re-checked after the lock). The lead header, `RecordNotes` and `DealLead` layout from feature 14 were reviewed in the same pass. A re-review of the fixes is not recorded.
  - Manual: the developer tested it and confirmed it on 2026-12-17. No per-item results were reported, so none are claimed.
  - NOT verified: `npm run test:db`; e2e; real concurrency (status against status, finish, archive, convert, undo, reassign, handover); `seed-dev-follow-ups.ts` (written, not run); which plan section 7 unit specs were written (not reported).
  - Open items from the review, left open: after a lead goes back to New with the plan switched off, its one remaining step can wrongly count as a finished plan; a 24rem column stays empty for a reader with neither TASKS nor ACTIVITIES view; the outcome buttons are disabled only while saving; the hidden "Added by" column is not in the plan.
  - Status: `[x]` in `build-plan.md`.

## 2026-12-17 - Feature 14: Activities & Timeline

- Built one timeline per lead, company, contact and deal: notes, calls, meetings, emails and record changes, newest first, with cursor paging. Staff log, edit and delete calls, meetings and emails, and add notes, on all four records (plan `context/plans/14-activities-timeline.md`). A company's timeline also gathers the entries of its contacts, its deals and the leads converted into it, only where the reader may open that record. Deal undo counts activities as use. The old `/history` routes and the lead notes routes are removed.
- Schema and data: `Activity.dealId` with an index and the `Activity_one_home` check (exactly one home, or the lead for converted leads), applied by the hand-written migration `20261217150000_add_activities_to_all_records`. Dev seed `seed-dev-activities.ts` is written and was not run by us.
- Files (partial list; the full list was not supplied): `server/prisma/schema.prisma`, `server/prisma/seed.ts`, `server/src/activities/` (controller, module, service, types), `server/src/accounts/`, `server/src/contacts/`, `server/src/deals/`, `server/src/leads/` and `server/src/audit/`. Client: `client/src/store/api/activitiesApi.ts`, `client/src/components/activities/` (`ActivityTimeline`, `ActivityEntry` with `ActivityCompactEntry`, `ActivityComposer`, `ActivityDialog`, `DeleteActivityDialog`, `RecordActivity`, `RecordNotes`, `TimelineRow`, `useActivityDialogs`), `client/src/components/common/HistoryEntry.tsx`, `client/src/components/deals/DealLead.tsx`, `client/src/hooks/useCompanyTimeZone.ts`, `client/src/lib/activities.ts`, `client/src/lib/company-time.ts`, and the company, contact, deal and lead detail views. `LeadNotes`, `LeadActivity`, `RecordHistory` and `leadNotesApi.ts` are deleted.
- Layout changes the developer asked for after the plan: company and contact tabs moved to the top right in the pill style of leads and deals, and the header card stays visible on every tab. Notes, calls, meetings and emails are added on the Overview of every record (`RecordNotes`, right column, 24rem), and the Activity tab is the timeline only. The company and contact Summary sits under the details. On a deal, the Lead records tab is removed and a Lead card (`DealLead`: name, phone, assigned to, added on, converted on, Open lead) sits on the Overview. Companies and contacts keep Lead records.
- Decisions:
  - Only people who can edit a record can add entries to it. Nothing that has not happened yet can be logged. Both were accepted on 2026-12-17 (plan 14, section 9).
  - Activity visibility follows the record it was logged on, not the author and not the ACTIVITIES scope. The lead's `accountId` and `contactId` links from a conversion are never used to decide visibility.
  - "Activity" is the one timeline tab, replacing History, so a record has one list of its own history.
- Validation:
  - Server: `tsc` exit 0, eslint clean, `npm run build` passes, `npm test` 324 of 324 pass (39 suites).
  - Client: `npx tsc --noEmit` exit 0, lint 0, `npm run build` passes.
  - Prisma: migration `20261217150000_add_activities_to_all_records` applied to the dev DB; `migrate status` up to date, no drift.
  - Real services on the dev DB, in rolled-back transactions: visibility; another tenant; edit and delete rights; converted and archived records; date rules; paging by 1, 2, 5 and 7 with ties (38 items, none lost or repeated); undo with and without a call on the deal. Row counts were unchanged afterwards.
  - Browser, with faked API data (orchestrator): company, contact, deal and lead pages on desktop; company, deal and lead pages on a phone; the log dialog; delete; focus; a note draft kept over a tab switch.
  - invariant-reviewer, one pass (focus on plan 5.1, 5.2, 5.4, 5.5, 5.6): no blockers; 2 should-fix and 8 nits, all fixed except one nit (two components in `ActivityEntry.tsx`, `ActivityEntry` and `ActivityCompactEntry`).
  - Manual: the developer tested it and replied "14 is done" (2026-12-17). No per-item results were reported, so none are claimed.
  - NOT verified: `npm run test:db`; e2e; concurrency races (save against archive, reassign, convert and undo); the reviewer's check of the post-plan layout changes; the developer's per-item results; the dev seed `seed-dev-activities.ts` (written, not run); the role and scope matrix in plan 14 section 7 (deferred to the combined test pass). `architecture.md`, `db-schema.md` and `code-standards.md` are updated.
  - Status: `[x]` in `build-plan.md`.

## 2026-12-17 - Feature 11a: Undo conversion

- Lets an Admin or Super Admin undo a lead conversion made by mistake (plan `context/plans/11a-undo-conversion.md`). The dialog lists the company, contact and deal that the conversion created. Each is ticked to delete and can be unticked to keep it. Records that existed before the conversion are shown as staying. Deleted records are removed permanently, not archived. A won or lost deal blocks the undo. Afterwards the lead is Qualified again with its notes and files. Client files: `components/leads/UndoConversionDialog.tsx`, `components/common/ScrollDialogContent.tsx`, `components/common/RecordHistory.tsx` (CONVERSION_UNDONE), `components/leads/LeadHeader.tsx` ("Undo conversion" menu item, shown with `actions.undoConversion`), `components/leads/LeadDetailView.tsx` (mounts the dialog), `store/api/leadConversionApi.ts`. The server files and migration names were not supplied; this list is partial.
- Server files: `server/src/conversion/`, `server/src/common/undo.ts`, and the undo facts and delete methods (`undoFacts`, `deleteForUndo`) of the accounts, contacts and deals services. Migration `20261217100000_add_undo_conversion`. The client files listed above are the UI side.
- Decisions (developer, 2026-12-17; plan section 10 overrides the rest): Admin and Super Admin only; permanent deletion; a won or lost deal blocks the undo.
- Validation (current tree, which includes 11a):
  - Server: `tsc` 0; eslint clean; `npm run build` passes; jest 269 of 269 (36 suites).
  - Client: `npx tsc --noEmit` 0; lint 0; `npm run build` passes.
  - The undo was run through the real services on the dev database, in rolled-back transactions.
  - invariant-reviewer, one pass: findings fixed; no blockers open.
  - Manual: the developer tested it by hand and said "undo is done" (2026-12-17). No per-item results were reported.
  - Status: `[x]` in `build-plan.md`.
  - NOT run: `npm run test:db`; e2e; concurrency. Not reported as checked: re-admission of the same email or website after undo, and the History row in the browser beyond the developer's test.

## 2026-12-17 - Leads and deals UI and behaviour round (not a build-plan feature)

- Shared arrow steps `StepPath` (`components/common/StepPath.tsx`) for the lead status path and the deal stage path. Only the current step is primary blue; the others are grey, and each step is as wide as its text. Files: `components/leads/LeadStatusPath.tsx`, `components/deals/DealStagePath.tsx`.
- Shared `DatePicker` (`components/common/DatePicker.tsx`): a calendar popover from `md` up and the native date input below it. Value and change are "YYYY-MM-DD". New shadcn `calendar` and `popover` (in `components/ui`, added by the CLI); new dependency `react-day-picker`. Used by `components/deals/DealFormSheet.tsx` and `components/leads/ConvertLeadDialog.tsx`.
- `PhoneInput` for every phone field: company, contact, lead and convert forms (`AccountFormSheet`, `ContactFormSheet`, `LeadFormSheet`, `ConvertLeadDialog`).
- Lead header contact row: phone and email on the left, the actions on the right (`components/leads/LeadHeader.tsx`, `LeadContactActions.tsx`).
- `ConvertLeadDialog` redesign: known lead data is locked read-only; each section (Company, Contact, Deal) has "Use existing" / "Create new" buttons. Converting now always creates a deal (developer decision): no checkbox. Staff without the deal permission (DEALS view and create, or DEALS assign for someone else's lead) see a "You can't convert this lead" refusal dialog. The dialog uses `ScrollDialogContent`.
- New lead status JUNK with its own reasons: Spam, Wrong or fake details, Job seeker, Competitor, Affiliate, Other (a note is required). Spam and Wrong or fake details moved off Unqualified; old leads keep them. Junk and Unqualified share the `unqualifiedReason` and `unqualifiedNote` columns. Migrations `20261217120000_add_lead_junk_status`, `20261217130000_add_junk_reasons` and `20261217130100_add_junk_reason_constraint`. Client: `components/leads/UnqualifyLeadDialog.tsx` (`to` prop: UNQUALIFIED or JUNK), `LeadStatusBadge.tsx`, `LeadStatusPath.tsx`, `LeadStatusMenu.tsx`, `lib/leads.ts`, `hooks/useLeadBoard.ts` (Junk column), `LeadFilters.tsx`.
- Validation (as reported by the orchestrator):
  - Server: `tsc` 0 errors; eslint clean; `npm run build` passes; `npm test` 269 of 269 pass (36 suites).
  - Client: `npx tsc --noEmit` 0; lint 0; `npm run build` passes.
  - Migrations applied to the dev database; schema up to date, no drift.
  - Seen in headless Chrome with faked API data: the lead page, the junk dialog, the board Junk column, the convert dialog (light theme, dark theme and a phone-width view) and the calendar.
  - Invariant review of this round, one pass: no blockers; 3 should-fix and 7 nits, all fixed. Fixes: no Undo offered when the old reason is no longer in that status's list; no `dark:` classes in `DatePicker`; "today" and Overdue use the company time zone through the new hook `hooks/useCompanyToday.ts` (`isOverdue` in `lib/deals.ts` takes `today`); the status is always sent with a reason; darker text on steps ahead; an arrow's point belongs to its own step; the date field reports blur after a choice; comments, indentation and `db-schema.md` corrected.
  - After the review fixes: client `tsc` 0, lint 0, `npm run build` passes; server jest 269 of 269. No re-review of the fixes is recorded.
  - NOT verified: dragging a card onto Junk; the deal page arrows and the deal form DatePicker in the running app; `npm run test:db`; e2e; concurrency.

## 2026-12-17 - Feature 13: Deals

- Built deals: the Deals board (one column per stage, Won takes no drop) and list, the deal page with stage path, stage history and History, lost reasons, reassign and hand-over, archive, tags, the Deals tab on the company page, a deal in lead conversion, and Settings > Currencies (AED default and USD, more added without a code change). Migrations `20261216180000_add_deals` (generated) and `20261216180100_add_deals_constraints` (raw SQL: money, currency, lost and note checks, the append-only trigger on `DealStageHistory`, and the widened `EntityTag` and `Lead` checks), both applied with `migrate deploy`; migration status is up to date. The full file list was not supplied; this list is partial. Client files the orchestrator confirmed exist: `components/deals/` (`DealsManagement`, `DealBoard`, `DealBoardColumn`, `DealBoardCard`, `DealStagePath`, `DealValueFields`, `DealContactSelect`, `LoseDealDialog`, `AccountDealsTab`, `DealStageHistory`, `DealFormSheet`), `components/common/MoneyValue.tsx`, `components/settings/currencies/CurrenciesManagement.tsx`, `hooks/useBoardMoves.ts`, `hooks/useStoredLayout.ts`, `hooks/useDealBoard.ts`, `hooks/useMoveDealStage.ts`, `lib/money.ts`, `store/api/dealsApi.ts`. The leads board moved its move state into `useBoardMoves` and its layout switch into `LayoutToggle` and `useStoredLayout` (the Lead-specific files were removed).
- Decisions (plan 13 section 9, answered 2026-12-16):
  - Removing a stage that has deals is refused; the deals must be moved first.
  - Manual moves may go to every open stage, Awaiting Payment included. Won is never set by hand. Feature 19 may revisit Awaiting Payment.
  - Lost reasons are a fixed list; Other needs a note.
  - The value is the price of one period (`AED 1,000/m`); the deal stores its billing period. There is no yearly or cross-currency total.
  - Currencies: AED is the default and USD is active from the start, with the `CURRENCY` setting (feature 13 plan 5.2a). Currencies with 3 or 4 decimals (BHD, KWD, OMR and others) cannot be added, because amounts are stored with two decimals.
  - Turning a currency off changes no existing deal. Changing the default affects new deals only.
- Validation:
  - Server: `tsc` exit 0, eslint exit 0, `npm run build` exit 0, `npm test` 227 of 227 pass (35 suites).
  - Client: `npx tsc --noEmit` exit 0, lint exit 0, `npm run build` exit 0. The build was rerun after the review fixes.
  - Rolled-back script on the dev database, run against the real modules and services: create; money and currency rules; moves; Undo with a stale version; Won refused for Super Admin; lost reasons; reopen; stage history; History; a hidden company or contact with no name or id in the response; stage removal refused with active and archived deals; tag merge; conversion with and without a deal; retry; a full rollback on a bad deal. All gave the expected results and row counts were unchanged. The last step did not run because the script's transaction timed out: the DELETE on `DealStageHistory` was not checked. The UPDATE on it was refused by the trigger.
  - invariant-reviewer, one pass: no blockers, 2 should-fix and 6 nits, all fixed (amount rounding for some currencies, duplicate DOM ids also in leads, currency options loading, hidden contact hint, refetch of stale lists, stage options error, stage history cache, ISO list: ANG to XCG and BGN removed). The fixes were not reviewed again. The reviewer rechecked the leads board after its move logic moved to `useBoardMoves`: no finding.
  - Manual: the developer replied "13 is done start 14" on 2026-12-17. No per-item results were reported, so none are claimed.
  - NOT verified: `npm run test:db`; e2e; real concurrent requests (two moves at once, move against stage removal, two admins changing currencies); browser checks by the orchestrator; the reviewer's re-check of the fixes; the DELETE trigger on `DealStageHistory`; the developer's per-item manual results. Features 01 to 13 are committed on `feature/crm-phases-1-4` (commit `1dabdda`).

## 2026-12-16 - Feature 12: Pipelines & Stages

- Built one configurable pipeline of stages, each with a name, a chance to win and a type (OPEN, WON or LOST): add, rename, reorder by drag or Move up and Move down, and remove. Awaiting Payment, Won and Lost sit at the end, can be renamed, and cannot be moved or removed. Server (`server/src/pipelines/`: service, controller, DTOs, `stage-rules.ts` with its spec, module). Migrations `20261216170000_add_pipelines_and_stages` and `20261216170100_add_pipelines_constraints` (raw SQL constraints), both applied with `migrate deploy`. The seed creates the pipeline only when none exists. Client (`client/src/`): `components/pipelines/` (`StagesManagement`, `StageTable`, `StageBadge`) and `hooks/usePendingOrder.ts`, which lead sources also use. The full file list was not supplied; this list is partial.
- Leads board fixes, reviewed with this feature: the drop target is `pointerWithin` only, so a drop on Converted no longer lands in a neighbour; a move ends only on a request that started after the save's own `fulfilledTimeStamp`; a column no longer shows the previous filter's leads after a failed load; a stale Unqualified lead no longer stays stuck; focus returns to the card's menu button after a menu move. Files include `components/leads/LeadBoard.tsx`, `components/leads/LeadsManagement.tsx`, `hooks/useLeadBoard.ts` and `hooks/useChangeLeadStatus.ts`.
- Decisions:
  - One pipeline for now.
  - Awaiting Payment, Won and Lost are fixed at the end and can be renamed only, so the system stages stay in place for later features.
  - Starting chances are 30, 60 and 90 for the default open stages.
  - Stage colours follow the stage type (blue open, green won, red lost), not the stage name, so a renamed stage keeps its colour.
  - The "Used for" text is chosen by type and system key, never by name.
- Validation:
  - Server: `tsc` exit 0, eslint exit 0, `npm run build` exit 0, `npm test` 169 of 169 pass (31 suites). `npx prisma migrate status` reports up to date.
  - Client: `npx tsc --noEmit` exit 0, lint exit 0, `npm run build` exit 0. The build was rerun after the board fixes.
  - Rolled-back script on the dev database against the real service: the seed run twice creates the pipeline once; add, reorder, rename and remove work; order is correct after a removed row; every refusal (stale order, fixed id in the order, duplicate name, Won probability, removing a fixed or the last stage, a 21st stage, another tenant) is refused as expected. Row counts were unchanged afterwards.
  - invariant-reviewer, one pass on feature 12 and the leads board: no blockers. Feature 12 had no findings. The leads board had 4 should-fix and 1 nit, all fixed. The orchestrator read the fixes; the reviewer did not look at them again.
  - Manual: the developer replied "yes I tested I think can move to 13" on 2026-12-16, after receiving test lists for Deal stages and the leads board. No step-by-step results were reported, so none are claimed.
  - NOT verified: `npm run test:db`; e2e; real concurrent requests (stage reorder and remove, leads board moves); browser checks by the orchestrator; a reviewer re-check of the board fixes; the developer's per-item results.

## 2026-12-16 - Feature 11: Lead Conversion

- Converts a qualified lead into a company and a contact in one transaction, linking the lead's notes and files to the new records and recording the conversion. Routes: `POST /leads/:id/convert`, `GET /lead-conversions`. Server (`server/src/`): `conversion/` module, migration `20261216160000_add_lead_conversion`. Client (`client/src/`): `components/leads/ConvertLeadDialog.tsx`, `components/leads/ConvertedLeadRecords.tsx` (on the company and contact detail pages), `store/api/leadConversionApi.ts`. The full file list was not supplied; this list is partial.
- Decisions:
  - New companies and contacts keep the lead's assignee (plan 11).
  - A retry creates no duplicates. Existing records keep their owner.
  - Deal creation is not part of this feature; it follows in feature 13.
- Validation:
  - Migration `20261216160000_add_lead_conversion` was not applied when first checked. It was then applied with `migrate deploy`, and migration status is up to date.
  - Server: `tsc` exit 0, eslint clean, `npm run build` OK, `npm test` 149 of 149 pass (29 suites).
  - Client: `npx tsc --noEmit` exit 0, lint clean, `npm run build` OK.
  - Rolled-back script on the dev database, against the real services, run twice: conversion creates the company and contact for the lead's assignee; notes and files are linked; audit rows are correct; a retry writes nothing; existing records keep their owner; staff scope is respected; every refusal is refused with nothing written; row counts unchanged.
  - invariant-reviewer, one pass on features 10 and 11 together: no blockers, 1 should-fix and 8 notes, all fixed. The reviewer did not cover `ConvertLeadDialog.tsx` or `LeadHeader.tsx`. The orchestrator read the dialog's main logic only.
  - The developer had it to test and then said "mark 11 as done" (2026-12-16).
  - NOT verified: `npm run test:db`; e2e; real concurrent requests (retry and race behaviour); browser checks by the orchestrator; the reviewer's coverage of `ConvertLeadDialog.tsx` and `LeadHeader.tsx`.

## 2026-12-16 - Feature 09: Lead Sources & Tags

- Built the lead source list and the tag management pages in Settings, and tag colours shown wherever a tag appears. DB: migrations `20261216090000_add_lead_sources_and_tag_audit` (Prisma-generated) and `20261216090100_add_lead_sources_constraints` (raw SQL: name, lowercase and position CHECKs) are applied. 12 starting sources are seeded; the built-in key is on "Meta Ads", which replaces "Facebook and Instagram ads" (plan 09 Q2). Server (`server/src/`): `lead-sources/` module, tag management in `tags/` (rename, colour, merge, delete), audit rows for sources and tags, and `common/authorization/can-reassign.ts` deleted as unused. Client (`client/src/`): pages `settings/lead-sources` and `settings/tags`, `components/lead-sources/`, `components/tags/`, `components/common/TagBadge.tsx`, `components/common/TagPicker.tsx` (values by id, new names only for people with `LEADS.configure`), `lib/tag-colors.ts`, `store/api/leadSourcesApi.ts`, `store/api/tagsApi.ts`. The full file list was not supplied; this list is partial.
- Decisions:
  - Managing lead sources and tags needs `LEADS.configure`, which Admin and Super Admin already have. No new permission module (plan 09 Q1 A).
  - Only people with `LEADS.configure` can create a tag from a company or contact form; the server refuses new names from everyone else (plan 09 Q4 B).
  - Tags on a record are sent by id, with names only for new tags, so an open form cannot bring back a tag that was renamed or merged.
  - Merge and delete add nothing to company or contact History; the change is logged once on the tag (plan 09 Q6 A).
  - After the developer's first test, tags are coloured as a whole (soft background, darker text of the same hue, at least 4.5:1 in both themes) with no icon. A tag without a colour stays neutral. This replaces Q5 A for tags only.
  - Lead sources are reordered by drag or by Move up and Move down; the "Built in" label is removed. Meta Ads can be renamed or deactivated but not deleted.
- Validation:
  - Server: `tsc`, `npm run lint` and `npm run build` pass. `npm test`: 117 of 117 pass (21 suites).
  - Client: `npx tsc --noEmit`, `npm run lint` and `npm run build` pass.
  - Rolled-back script on the dev database: rename, merge, delete, staff refusal, reorder, stale order, the built-in limit and the last-active limit gave the expected results. Row counts were unchanged afterwards.
  - Manual: the developer tested the feature by hand and replied "start review" with three change requests (drag reorder, remove the "Built in" label, colour the whole tag). After those were built, the developer replied "09 is done" (2026-12-16). Per-item results were not reported, so none are claimed.
  - invariant-reviewer: one pass, no blockers, 1 should-fix and 7 notes; all fixed except one note, which is deferred to feature 10: accounts and contacts write `EntityTag` directly, and one shared `TagsService` method should do it. The reviewer read code only and did not cover the list, tag badge, picker and merge files, which were changing while the review ran; the orchestrator read the main drag and colour code. The same pass covered feature 08's ownership and audit server code briefly (no blockers; return types added).
  - NOT verified: `npm run test:db`; e2e; real concurrency (races, deadlock retry); the reviewer's coverage of the list, tag badge, picker and merge files; orchestrator browser checks; per-item manual results. The combined test pass list is in Open decisions.

## 2026-12-15 - Feature 07a: Multi-select list filters

- Contacts and Companies list filters take several values per field (any of them matches; fields combine with AND; scope unchanged). No Prisma changes. Server (`server/src/`): `GET /contacts` takes `ownerIds`, `tagIds`, `accountIds`, `roles` and `noAccount`; `GET /accounts` takes `ownerIds`, `tagIds`, `statuses` and `industries`; shared `toList` in `common/transforms.ts` with its spec. The old singular params are removed and now return 400. Client (`client/src/`): `components/common/MultiFilterSelect.tsx`, `lib/list-params.ts`, `listFilterChips` in `components/common/ActiveFilterChips.tsx`, rewritten `hooks/useSelectedFilterNames.ts` and `hooks/useUrlQuery.ts` (`setParams` accepts a function of the latest pending query and returns `latestParams`; the pending queue is dropped on leaving the route), and `OwnerFilterSelect`, `TagFilterSelect` and the filter panels. URL keys are unchanged and stay singular. The full file list was not supplied; this list is partial.
- Decisions:
  - Records (Active / Archived) stays single choice. Users and Teams keep their filters.
  - Quick ticks are sent as add or remove changes built on the latest pending query, so two ticks in one field are not lost.
  - Chips: one per value up to 3 values per field; more gives one "Owner: 5 selected" chip that clears the field.
  - Standing rule for later lists is in `ui-rules.md` and `code-standards.md`.
- Validation:
  - Server: `tsc` exit 0, `npm run lint` clean, `npm run build` OK, `npm test` 98 of 98 pass (16 suites).
  - Client: `npx tsc --noEmit` exit 0, `npm run lint` clean, `npm run build` OK.
  - Manual: the developer tested the filters by hand and replied "filters work". Per-item results were not recorded, so none are claimed.
  - Review: no separate invariant-reviewer pass was run. The orchestrator read the main server and client code. Marked done on the developer's decision, as an exception to the reviewer gate.
  - NOT verified: `npm run test:db`; e2e; automated browser tests; multi-value filters never widen Own or Team scope; `accountIds` without `ACCOUNTS.view` returns nothing; `noAccount` together with `accountIds`. These are on the combined test pass list (Open decisions).

## 2026-12-15 - Feature 07: Contacts

- Built the Contacts model and screens. DB: migrations `20261215120000_add_contacts` (Prisma-generated) and `20261215120100_add_contacts_constraints` (raw SQL: partial unique index `Contact_one_primary_per_account`, 6 CHECKs, and `EntityTag` now requires exactly one of `accountId` or `contactId`); dev seed `prisma/seed/seed-dev-contacts.ts` (12 sample contacts, idempotent, dev only). Applied to the dev DB with `migrate diff` and `migrate deploy`, because `migrate dev` needs an interactive shell. Server (`server/src/`): `contacts/` (GET `/contacts`, `/contacts/duplicates`, `/contacts/:id`; POST, PATCH, archive and unarchive), `AccountsService.lockForLink`, `common/errors/field-error.ts`, `common/normalize/phone-search.ts`. Client (`client/src/`): `store/api/contactsApi.ts`, `components/contacts/*`, pages `/contacts` and `/contacts/[id]`, a teal nav item, and a Contacts tab on the company page. The full file list was not supplied; this list is partial.
- Decisions:
  - Plan 07 section 9: the developer accepted all recommended answers on 2026-12-15.
  - Review fixes: role flags are decided from the request, not from a read taken before the lock; tags are written after the guarded row write (contacts and accounts); phone search re-checks the 3-digit minimum after zeros are stripped; the company Contacts tab shows an error with Retry when a page fails; a role box can be ticked again after a mis-click on a hidden or archived company; company, role and parent-company errors are linked with `aria-describedby`; filter chips keep the picked company, owner or tag name.
  - Known limits (accepted): an unrecognised unique conflict returns a generic 409; a phone-like search searches phones only; after a reload a filter chip can show the generic label "Selected company" when the value is outside the first 50 options; the Contacts and Companies lists replace rows with an error if a background refresh of the current page fails.
- Validation:
  - Server: `tsc` exit 0, `npm run lint` clean, `npm run build` OK, `npm test` 94 of 94 pass. Run by the orchestrator after the review fixes.
  - Client: `npx tsc --noEmit` exit 0, `npm run lint` clean, `npm run build` OK, with routes `/contacts` and `/contacts/[id]` built.
  - Manual: the developer tested the manual test list as built and replied "start the review" when everything worked. Individual items were not recorded separately.
  - invariant-reviewer: one pass, no blockers. 3 should-fix and 4 nits, all fixed after the manual test. The fixes were checked by typecheck, lint, build and unit tests. The developer then tested the fixes by hand and reported "tested all working fine" (2026-12-15).
  - NOT verified: `npm run test:db`; the contacts e2e suites; automated browser tests; contact scope per role; primary races; the DB constraints; simultaneous tag edits; archive and unarchive by role; Companies regression after the shared code moved. All are on the combined test pass list (Open decisions).

## 2026-12-15 - Feature 06: Accounts (shown as Companies)

- Built the Accounts model and the Companies screens. Server (`server/src/`): `accounts/` (list, detail, create, edit, archive, unarchive, duplicate check, parent options), `tags/` (tag options and `resolveByNames`), `common/normalize/` (domain, company name, TRN, tag name, phone), `GET /users/owner-options` in `users/`. Generic helpers moved from `users/` to `common/db-helpers.ts` and `common/transforms.ts`. Migrations: `accounts/tags` (Prisma-generated) and `constraints` (raw SQL). Dev seed of 8 companies, dev only. Client (`client/src/`): `/companies` and `/companies/[id]`, with `/accounts` redirecting to them; `components/accounts/`, shared list and picker components in `components/common/`, `components/layout/ListPageLayout.tsx`, `lib/shell-padding.ts`, `lib/list-return.ts`, `hooks/useColumnVisibility.ts`, `hooks/useExitableDialog.ts`, `store/api/accountsApi.ts` and `tagsApi.ts`. The full file list was not supplied; this list is partial.
- Decisions (developer, 2026-12-14/15):
  - UI label is Company / Companies. Code, the `/accounts` API routes and the Prisma model stay `Account`.
  - Dense, full-bleed lists. Filters are an inline collapsible panel of dropdowns. The columns menu is remembered in localStorage. Rows per page are in the URL (`size`). Pagination is always at the bottom.
  - Create and edit use a wide side sheet with a "More details" section. An edit PATCH sends only the changed fields.
  - Phones are validated with google-libphonenumber on both sides and stored as E.164. The client uses react-phone-input-2; libphonenumber-js was removed. Country is a dropdown defaulting to AE.
  - Colour is used only on sidebar icons, the active nav item and the theme toggle icon. Tinted palettes and gradient buttons were rejected. The theme toggle cycles on click with a circle reveal. Page top padding was reduced.
  - Owner filter uses `GET /users/owner-options`, so roles without `USERS.view` can still filter by owner.
  - Domain 409 has no `fieldErrors`, so the client maps it by message. Tag links use `createMany` with `skipDuplicates`.
  - Later or not decided: a global header search is a later idea, not planned. Saved filters with counts and bulk row selection were suggested for Leads and not decided.
  - Lesson: `cacheComponents` keeps the previous route mounted but hidden (React Activity), so the shell must never use `:has()` to react to page content. Dialogs close in an effect cleanup. `useUrlQuery` ignores other routes.
- Validation:
  - Client: `npx tsc --noEmit`, `npm run lint`, `npm run build`: pass.
  - Server: `tsc`, `npm run lint`, `npm run build`: pass. `npm test` (unit): 84 of 84 tests pass in 13 suites.
  - Manual: the developer tested the list, create form and detail page as built, then the edit form and the other behaviour changed by the review fixes. Accepted on 2026-12-15.
  - invariant-reviewer: first pass found 1 blocker (an edit could unlink a parent the user cannot see), 5 should-fix and 8 nits. Recheck found no blockers, 3 should-fix and 4 nits. All were fixed except one rare `useUrlQuery` case: a filter change dropped by a cancelled navigation can be applied with the next one.
  - The last fix round (R1 to R7) was checked by tsc, lint, build and the orchestrator. It was not re-reviewed by invariant-reviewer.
  - NOT verified: `npm run test:db`; the accounts scope and archive e2e; the concurrent edit and archive race; company name, TRN and tag normalizer specs; domain uniqueness; parent loops; the country default; phone validation through the API. No permission or scope tests were run. All of these are on the combined test pass list (Open decisions). Also not reported: behaviour at real data volumes.

## 2026-12-14 - Feature 05: App Shell

- Built the authenticated app shell and the page header system. Client only (`client/src/`), no API or Prisma changes. Files: `components/layout/` (`AppShell.tsx`, `AppSidebar.tsx`, `AppHeader.tsx`, `MobileBottomNav.tsx`, `UserMenu.tsx`, `ThemeToggle.tsx`, `SkipLink.tsx`, `BrandMark.tsx`, `ContentSurface.tsx`), `components/providers/ThemeProvider.tsx`, `components/settings/SettingsTabs.tsx`, `lib/navigation.ts` (`NAV_ITEMS`, route map `getPageMeta`, `isNavItemActive`), `hooks/useSignOut.ts`, `hooks/use-mobile.ts`. Replaced `components/auth/SignOutButton.tsx` (now `useSignOut`) and deleted `components/settings/SettingsNav.tsx`. The roles page uses a master-detail layout inside one `ContentSurface`. The file-level list of other pages changed was not supplied. shadcn primitives installed via the CLI: sidebar (with its sheet, tooltip and `hooks/use-mobile.ts`, which was rewritten with `useSyncExternalStore` to pass lint), avatar. The full file list was not supplied; this list is partial.
- Decisions (developer, 2026-12-14). Plan Q1–Q11 accepted, then revised after the developer's manual test:
  - The page title is shown only in the h-14 `AppHeader`, with no description. It is the page's only h1. Titles come from the `getPageMeta` route map in `lib/navigation.ts`, where the longest prefix wins. New pages add an entry there and render no h1.
  - Settings uses top, URL-driven link tabs (`SettingsTabs`) instead of a side `SettingsNav`. The sidebar is the only vertical nav.
  - `UserMenu` shows name, email and one role label (a Super Admin badge only).
  - Shell background `bg-muted/40` with full-width content (no max-width). Main padding `px-4 pt-6 pb-24 sm:px-6 sm:pt-8 md:pb-6 lg:px-8 lg:pt-10`. Content sits in `ContentSurface` panels, which are never nested. No header separator.
  - ui-rules.md and ui-tokens.md were updated by the orchestrator (header title `text-lg` exception). The sidebar cookie, keyboard shortcut and breakpoint are recorded in library-docs.md.
- Validation:
  - Client: `npx tsc --noEmit`, `npm run lint`, `npm run build`: pass. All protected routes built as Partial Prerender.
  - No server changes, so no server checks were run for this feature.
  - Manual: the developer tested persistent sign-in, theme switching and the layout by hand.
  - No automated tests were written for 05.
  - invariant-reviewer: one pass, no blockers. Should-fix items fixed: `SettingsTabs` focus ring; `ContentSurface` uses `bg-card`; `getPageMeta` uses longest-prefix matching. Nits fixed: the mobile Menu button has `aria-haspopup` and `aria-expanded` and a focus ring; `PermissionMatrixTable` module column is `sticky start-0` (RTL-safe); decorative icons are `aria-hidden`; a dead `disabled` prop on `UserMenu` was removed; prettier run on touched files.
  - Left open by the reviewer: `DashboardPlaceholder` keeps `max-w-xl` until feature 26. 12 older client files have prettier drift (for example `LoginForm.tsx` and `ResetPasswordForm.tsx`). This is formatting only and is tracked under Open decisions.
  - NOT verified: automated tests (none exist for 05), behaviour at real data volumes, and any server or DB behaviour (not touched).

## 2026-12-14 - Feature 04: Users & Teams

- Built the users and teams modules and their settings pages. Server (`server/src/`): `users/` (create with emailed 72 h invite links reusing `PasswordResetToken`, edit details, assign role and team, deactivate and reactivate, `GET /users/role-options`), `teams/` (create, rename, change manager, members, delete), `common/authorization/role-escalation.ts`, and a reporting-loop check (50 hops) under a per-company advisory lock. Deactivation revokes sessions and outstanding links in one transaction. Migration `20261214123003_add_user_password_set_at_and_lock_roles_module` adds `User.passwordSetAt` (with backfill) and resets the ROLES permission rows. Roles: `@SuperAdminOnly()` on all `/roles` routes, including the new `POST /roles/:id/default`. Client: routes `/settings/users`, `/settings/teams` and `/set-password`; `client/src/components/users/` (UserTable, UserStatusBadge, UserCombobox, dialogs), `client/src/components/teams/` (TeamTable, MemberPicker, dialogs), `client/src/components/common/` (ListPagination, OptionSelect), `client/src/components/auth/SuperAdminGate.tsx`, the invite variant of `ResetPasswordForm`, `client/src/store/api/usersApi.ts` and the teams and roles RTK Query endpoints. shadcn primitives installed via the CLI: dropdown-menu, combobox, input-group. The full file list was not supplied; this list is partial.
- Decisions (developer, 2026-12-14):
  - Q2 changed: Roles & Permissions are Super Admin only. The ROLES module is not configurable: the server rejects changes to it, its rows are forced to all-false, the migration resets them, the seed gives ADMIN no ROLES permission, and the matrix hides it. `SuperAdminGate` guards `/settings/roles`.
  - Q3 changed: structure changes are permission-based (USERS create, edit and delete at any scope); scope decides which users and teams a user sees.
  - Role assignment: a non-Super-Admin can assign only roles no wider than their own, never Super Admin, and can manage only users whose current role they could assign (`common/authorization/role-escalation.ts`).
  - Review-time decision: team members see the whole team. The team detail lists all members, even those hidden on the Users page. Members carry `manageable`, and removing a non-manageable member returns 403.
  - Other answers, as recommended: emailed 72 h invite links reuse `PasswordResetToken` (in dev without SMTP the link is logged); one team per user; `Team.managerId` required; single `name` field; deactivate only, no delete; no self role change and no self deactivation; a guard keeps at least one active Super Admin (counts only Super Admins with `passwordSetAt`); "Make default" is Super Admin only; `/settings/teams` is a separate page; no seeded users or teams; the users list shows Active and Invited by default.
- Validation:
  - Server: `npx tsc --noEmit`, `npm run build`, `npm run lint`: pass. `npm test`: 11 suites, 74 tests pass. These do not cover feature 04.
  - Client: `npx tsc --noEmit`, `npm run lint`, `npm run build`: pass. Routes `/settings/users`, `/settings/teams` and `/set-password` built.
  - Manual: the developer tested the feature by hand.
  - invariant-reviewer: one pass, no blockers. Should-fix items fixed: changing a manager and deleting a team require managing the current manager; team delete runs in a transaction under the company lock (P2025 maps to 404, P2003 maps to 409); removing a non-manageable member returns 403 (it was a silent skip); role mutations invalidate Role OPTIONS, and user update invalidates User LIST. Nits fixed: the invite log uses the user id, not the email; the own-role select is disabled; the Role filter merges assignable roles with roles seen in results; Back and Forward sync the search box.
  - Accepted limits: team pickers cap at 100 teams (the API maximum). A team-scoped creator can create a user they cannot see afterwards.
  - NOT verified: `npm run test:db`. No automated tests were written for 04, so the plan's Test line (deactivated user cannot log in; team scope resolves) is not automated. `server/test/roles.e2e-spec.ts` and `server/test/seed.e2e-spec.ts` expect the old ROLES behaviour and will fail until updated. Not reported: behaviour against a real multi-user dataset, and invite delivery through production SMTP.

## 2026-12-14 - Feature 03: Roles & Permissions

- Status: marked `[x]` Done in `build-plan.md` on the developer's decision (2026-12-14), accepted on their manual test plus one reviewer pass. Automated DB tests were NOT run, so this is an accepted exception to the test gate, not a passing result.
- Built the roles module and the permission matrix editor. Server (`server/src/`): `roles/` (`roles.module.ts`, `roles.controller.ts`, `roles.service.ts`, `roles.types.ts`, `dto/`; matrix CRUD, Super Admin only), global `PermissionGuard` (second `APP_GUARD`, default-deny), `@RequirePermission`, `common/authorization/` (`owner-scope.ts` for `ownerScope()`, `has-permission.ts`, `is-super-admin.ts`, `permission-matrix.ts`, `permission-action.ts`, `route-access.ts` for handler-first metadata resolution used by both guards), `AuthUser.teamScopeUserIds` (self, managed team members and direct reports, same company), `loadAuthUser` rejects a role from another company. No Prisma schema or migration changes. Client: `client/src/app/(protected)/settings/layout.tsx`, `settings/page.tsx`, `settings/roles/page.tsx`, `client/src/components/roles/` (RoleList, RoleEditor, PermissionMatrixTable, UnsavedChangesDialog), `client/src/components/settings/SettingsNav.tsx`, `client/src/components/auth/PermissionGate.tsx` and `AccessDenied.tsx`, `client/src/lib/navigation.ts` (`NAV_ITEMS`, rendered in 05), and `client/src/store/api/rolesApi.ts`. shadcn primitives installed via the CLI: table, checkbox, select, dialog, alert-dialog, textarea. Plan: `context/plans/03-roles-permissions.md`.
- Decisions (developer, 2026-12-14): all Q1–Q15 recommendations from the plan were accepted.
  - Q1: custom roles can be created and deleted; built-in roles cannot be deleted.
  - Single company per deployment in v1.
  - Every handler has exactly one of `@Public()`, `@AuthenticatedOnly()` or `@RequirePermission()`. The global guard denies by default.
  - Role changes are logged as `[roles:<method>]` console lines. Audit rows come in feature 08.
- Process change (developer, 2026-12-14). This replaces the "lean testing" process decision recorded in the 02a entry below. There is no automated test step per feature. The flow is: build → orchestrator `tsc`, lint, build and unit `npm test` → developer manual test → one invariant-reviewer pass → docs. A combined test pass on permissions/scope and money is offered before real staff or client data goes in (see Open decisions).
- Forward notes for later features (from plan 03 §8, now in `build-plan.md`): 04 adds `GET /users/role-options` and the default-role / `isDefault` change; 05 renders `NAV_ITEMS`; 08 writes role change audit rows.
- Validation:
  - Server: `npx tsc --noEmit`, `npm run build`, `npm run lint`: pass. `npm test`: 11 suites, 74 tests pass. These do not cover feature 03.
  - Client: `npx tsc --noEmit`, `npm run lint`, `npm run build`: pass. Routes `/settings` and `/settings/roles` built.
  - Manual: the developer tested the feature by hand.
  - invariant-reviewer: one pass, no blockers. Should-fix items fixed: class-level vs handler-level metadata could fail open (now handler-first, shared by both guards); `RoleEditor` showed stale data after switching roles (now uses `currentData`); `ownerScope` built on `scopeUserIds`; delete shows a `lockReason`; P2002 is mapped by target with one code retry; P2025 maps to 404; `ArrayUnique` is null-safe; the list loads `_count` only; `RolesService` is no longer exported; "This role no longer exists" message is shown.
  - Skipped (cosmetic): a cached role's editable/deletable state can be stale after the caller's own ROLES permissions change. The server enforces the rule, so this is UX only.
  - NOT verified: `npm run test:db`. `server/test/roles.e2e-spec.ts` and `server/test/owner-scope.e2e-spec.ts` were written but not run. Plan §7 unit specs `permission.guard.spec.ts` and `owner-scope.spec.ts` were not written. No guard test covers the built-in roles or the Own / Team / Company scopes yet. Not reported: behaviour against a real multi-user dataset.

## 2026-12-14 - Feature 02a: Forgot Password

- Status: marked `[x]` Done in `build-plan.md` on the developer's decision (2026-12-14), accepted on their manual test. The DB tests below were NOT run, so this is an accepted exception to the test gate, not a passing result.
- Built the emailed one-time password reset. Server: a password-reset flow in `server/src/auth/` (request and reset endpoints, single-use token, 30-minute expiry, all sessions revoked on reset), `server/src/auth/auth.tokens.ts` (injection token; the reset link is built from the validated `CLIENT_URL`), `server/src/common/errors/describe-error.ts` (shared `describeError` / `describeMailError`, so Prisma and nodemailer messages never log email or token hash), `server/src/mail/` (SMTP via `SMTP_*` env vars; the reset link is logged to the console when SMTP is unset in dev), migration `20261214110517_add_password_reset_token` (3 CHECK constraints). Client: `client/src/components/auth/ForgotPasswordForm.tsx`, `ResetPasswordForm.tsx`, `PasswordRequirementList.tsx`, `AuthPageShell.tsx` (replaces the inline split layout in the login page), `client/src/app/(auth)/forgot-password/page.tsx`, `client/src/app/(auth)/reset-password/page.tsx`, `client/src/lib/constants.ts` (`INVALID_RESET_LINK`), and the `LoginForm` forgot-password slot. Server tests: `server/test/password-reset.e2e-spec.ts` and `password-reset-units.e2e-spec.ts` (DB suites, not run), plus the mail and password-reset unit specs. The exact full file list was not supplied.
- Decisions:
  - All Q1–Q21 recommendations from the feature plan were accepted.
  - Q9: SMTP config stays in `SMTP_*` env vars for now. Moving it to a MAIL Setting is an open decision. `CLAUDE.md` Known-conflicts table has a row for this (developer decision, 2026-12-14).
  - Dev without SMTP logs the reset link and the email to the server console, by design.
  - The reset token is read from the URL fragment and stripped with `replaceState`. The reset page uses `no-referrer`, so the token does not leak in the Referer header.
  - The cooldown race is closed with `pg_advisory_xact_lock` inside the transaction. `PasswordResetService` is no longer exported.
  - Invalid or expired links show the shared `INVALID_RESET_LINK` message. The forgot-password form has a persistent `role="status"` live region so the confirmation is announced.
  - Process decision (developer, 2026-12-14): lean testing for every feature. Test only permission/scope, money/invariant behaviour and one happy path per new endpoint. Run only the affected DB suites per feature. Run the full `test:db` at the end of each phase. One reviewer pass unless there is a blocker. (Superseded by the process change in the feature 03 entry above.)
- Validation:
  - Server: `npx tsc --noEmit`, `npm run build`, `npm run lint`: pass. `npm test`: 11 suites, 74 tests pass (includes the new mail and password-reset unit specs).
  - Client: `npx tsc --noEmit`, `npm run lint`, `npm run build`: pass. Routes `/forgot-password` and `/reset-password` built.
  - DB tests (`npm run test:db`): NOT run for 02a. `password-reset.e2e-spec.ts` and `password-reset-units.e2e-spec.ts` are written but not run. The developer stopped the test run.
  - Manual: the developer's SMTP server delivered the reset email, and the password was reset successfully.
  - invariant-reviewer: one pass, no blockers. Should-fix items fixed: Prisma and nodemailer error messages could log email or token hash (fixed with `describeError` / `describeMailError`). Nits fixed: cooldown race, reset link origin, `PasswordResetService` export, live region in `ForgotPasswordForm`, shared `INVALID_RESET_LINK`.
  - Not verified: the DB e2e suites above, and `npm run test:db`. Not reported: the reset flow against production SMTP settings and production cookie or HTTPS behaviour.
  - Open, pre-existing from 02: the refresh-session revoke `updateMany` under READ COMMITTED can miss a session rotated concurrently mid-statement in `changePassword` and reset. Fix later by locking the user row.

## 2026-12-14 - Feature 02: Auth

- Built password login, rotating refresh sessions, logout, password change, and the client auth flow. Server: `server/src/auth/` (Passport JWT, global `JwtAuthGuard`, `@Public()`, bcrypt), `server/src/app.setup.ts` (throttler wiring), migration `20261214080000_add_refresh_session_rotation_link`. Client: `client/src/app/(auth)/login/page.tsx`, `client/src/app/(protected)/layout.tsx`, `client/src/app/(protected)/profile/page.tsx`, `client/src/components/auth/` (LoginForm, LoginBrandPanel, PasswordInput, AuthGate, ChangePasswordForm, SignOutButton), `client/src/store/api/authApi.ts`, `client/src/store/api/baseApi.ts`, `client/src/store/slices/authSlice.ts`, `client/src/lib/` (api-error, safe-next-path, password-policy), `client/src/components/providers/StoreProvider.tsx`. Server tests: `server/test/auth.e2e-spec.ts`, `auth-units.e2e-spec.ts`, `token-service.e2e-spec.ts`, `jwt-extractor.e2e-spec.ts`.
- Decisions:
  - Access JWT lasts 15 minutes and is bound to a session. The refresh token is opaque, stored as a SHA-256 hash, slides over 7 days, and rotates on every refresh. Reuse is detected through `replacedById` with a 30-second grace window.
  - Cookies: `vista_at` (path `/`) and `vista_rt` (path `/auth`). Both are httpOnly and SameSite=Lax, and Secure in production. Rate limiting uses `@nestjs/throttler` in memory with normalised IP trackers.
  - `RefreshRaceException`: a 401 caused by a concurrent-refresh race does not clear cookies. This is the developer's decision for the two-tab case.
  - Client: `userSignedOut` flag in `authSlice`. `hadToken` guard in `baseApi` for the single-flight refresh. `AuthGate` drops `next` after sign-out, which fixes a blank page on Back. `StoreProvider` is wrapped in Suspense because of Cache Components and `Math.random` in `configureStore`.
  - Unknown routes return 404, not 401, because Nest runs no guards on unmatched routes.
  - Login is a split layout (LoginBrandPanel plus the form column) with brand "Vista CRM", a "Staff sign-in" label, a PasswordInput with an eye toggle and a Caps Lock hint. `ui-rules.md` has a hero-type exception for this (developer decision, 2026-12-14).
  - Password policy (developer decision): 8+ characters, with an uppercase letter, a lowercase letter, a digit and a symbol, and at most 72 UTF-8 bytes. The new password must differ from the current one. Client messages match the server verbatim. This answers the 12+ character question from plan 01.
  - `spinner.tsx` removed. `sonner` and `next-themes` approved. `lucide-react` uninstalled in favour of Hugeicons.
- Validation:
  - Server: `tsc`, `npm run build`, `npm run lint`: pass.
  - Server `npm test` (unit): 7 suites, 39 tests, pass.
  - Server `npm run test:db` on the dev DB, every test in a rolled-back transaction: `auth.e2e` 39 pass (dev-count guard pass); `auth-units`, `token-service` and `jwt-extractor` 14 pass; `schema-constraints` pass (count not reported); `seed.e2e` 16/16 pass (dev-count guard pass).
  - The first `seed.e2e` run failed its dev-count guard. The cause was the developer's own open browser tab rotating a refresh session, not a test leak. The re-run after the tabs were closed passed.
  - Client: `npx tsc --noEmit`, `npm run lint`, `next build` (routes `/`, `/_not-found`, `/dashboard`, `/login`, `/profile`): pass.
  - Manual: the developer confirmed login works in the browser.
  - invariant-reviewer, two passes. Pass 1 found a blocker: an open redirect through `next=/%09/evil.com`. Fixed: `safe-next-path` rejects control characters and backslashes and requires the same origin after parsing. Pass 2: all should-fix items and nits fixed, no blockers remaining.
  - Not verified: the production build with Secure cookies over HTTPS (not reported). Rate limits are in memory, so they are per instance and will not hold across multiple server instances (not reported). Behaviour of the two-tab race beyond the developer's report (not reported).

## 2026-12-14 - Feature 01: Database Schema

- Built the server database layer for six foundation tables (Company, User, CompanyRole, RolePermission, RefreshSession, Team) on Prisma 7.10.1 with enums SystemRole, PermissionModule (17 values) and PermissionScope. Migrations: `20261214073525_init_company_users_roles`, `20261214073740_add_company_users_roles_constraints` (raw SQL: partial unique index for one default role per company, plus CHECK constraints on role code, system flag, email normalisation, self-manager and token hash format). Migration `20261214073631_init_company_users_roles` is an empty stray that is applied; removing it needs a DB reset.
- Seed (`runSeed`, idempotent): one company, five built-in roles (SUPER_ADMIN, ADMIN, MANAGER, SALES, SERVICE_STAFF), 17 permission rows for each of the four configurable roles (68 total), no rows for SUPER_ADMIN, default role SALES, Super Admin user from env.
- Files touched (`server/`): `prisma.config.ts`, `prisma/schema.prisma`, `prisma/seed.ts`, `prisma/seed/built-in-roles.ts`, `prisma/seed/run-seed.ts`, `src/common/constants.ts` (BCRYPT_ROUNDS = 12), `src/main.ts` (`dotenv/config` import, `void bootstrap()`), `tsconfig.build.json`, `.gitignore`, `eslint.config.mjs`, `package.json` (prisma:generate, postinstall, test:db scripts), `test/helpers/db.ts`, `test/seed.e2e-spec.ts`, `test/schema-constraints.e2e-spec.ts`, `test/jest-db.json`, `test/jest-e2e.json` (excludes DB suites). No NestJS module, route or client code (by plan).
- Decisions (developer, 2026-12-14):
  - Five built-in roles; `canSend` is a ninth capability flag; default role for new users is SALES.
  - RBAC follows the earlier vistahr app: Super Admin is identified by `systemRole = SUPER_ADMIN`, has full access through a code bypass, has no permission rows, is hidden from the matrix and locked. All other roles are configurable.
  - No separate test database. DB tests run against the dev database inside transactions that always roll back. Residual risk: lock contention on the dev DB during the ~4.5 min run. Consider a Neon branch as an isolated test DB later.
  - Prisma pinned to 7.10.1 because the npm `latest` tag pointed at 8.0.0-rc. Generator option `importFileExtension = ""` added so ts-node can run the seed.
  - Feature 01 has no screen, by plan. The first visible UI is feature 02 (login).
  - Raw-SQL constraints are in a separate migration, and the stray empty migration stays applied.
  - Commit this feature separately from the earlier shadcn client scaffolding, which is still uncommitted.
- Validation:
  - `npx tsc --noEmit` (server): pass. `npm run build`: pass. `npm run lint`: 0 errors, 0 warnings. `npm test`: 1 suite, 1 test passed.
  - `npm run test:db`: 2 suites, 21 tests passed (~273 s), run against the remote Neon dev DB inside rolled-back transactions. Dev counts before and after were identical: companies 1, roles 5, permission rows 68, users 1, teams 0, refresh sessions 0.
  - `npx prisma migrate status`: 3 migrations, up to date.
  - Seed run twice on the dev DB. Run 1 created 1 company, 5 roles (SUPER_ADMIN 0 permission rows; ADMIN, MANAGER, SALES, SERVICE_STAFF 17 each), default role SALES, 1 admin user. Run 2 created nothing and the admin password hash was unchanged.
  - invariant-reviewer: 0 blockers. Should-fix items were fixed (runtime guard so test helpers cannot write outside the rollback transaction; `test:e2e` excludes DB suites; dev-DB test asserts per systemRole instead of totals). Nits fixed (falsy-throw handling, seed cast, seed no longer prints raw DB error text, floating promise).
  - Not verified: `prisma migrate diff --from-migrations` (needs a shadow database URL; a live-DB-vs-schema diff was empty instead). `server/.env.example` contents were not checked (agents cannot read `.env.*`). Manual Prisma Studio check from plan section 7 not reported. No UI exists to check.

## Current status

- Features 20 (proforma invoices) and 21 (onboarding & engagements) are `[x]` as of 2026-12-22. Feature 21 records: the Feature 21 entry above. Feature 20 closure records: the 2026-12-22 Feature 20 closure entry above.
- Next: feature 22 (Billing cycles, payments, tax invoice attach). Carries over from 21: a paid first proforma does not yet mark the cycle paid, the client Active or the deal Won; the Monthly-versus-one-time warning is open.
- Features 01 (database schema) and 02 (auth) are done. Server auth and the client login, protected layout and change-password flow are in place.
- Feature 02a (forgot password) is marked done on the developer's decision (2026-12-14), accepted on their manual test. Its DB e2e suites are written but not run; they run at the Phase 1 end-of-phase full `test:db`.
- Feature 03 (roles & permissions) is marked done on the developer's decision (2026-12-14), accepted on their manual test plus one reviewer pass. Its DB e2e suites are written but not run, and its plan §7 unit specs are not written (see Open decisions).
- Feature 04 (users & teams) is marked done on the developer's decision (2026-12-14), accepted on their manual test plus one reviewer pass. No automated tests were written for it. Its stale DB suites (`roles.e2e-spec.ts`, `seed.e2e-spec.ts`) need updating at the combined test pass (see Open decisions).
- Feature 05 (app shell) is marked done on the developer's decision (2026-12-14), accepted on their manual test plus one reviewer pass. Client checks pass. No automated tests were written for it.
- Phase 1 (foundation) is complete.
- Feature 06 (accounts, shown to staff as Companies) is marked done on the developer's decision (2026-12-15), accepted on their manual test of the list, create form, detail page and edit form, including the review fixes, plus two reviewer passes. Its DB e2e, permission and scope tests are not run (see Open decisions).
- Feature 07 (contacts) is marked done on the developer's decision (2026-12-15). Accepted on the developer's manual test ("start the review"), plus one reviewer pass. The review fixes were then tested by hand by the developer ("tested all working fine", 2026-12-15). Its DB, e2e and automated browser tests are not run (see Open decisions).
- Feature 07a (multi-select list filters) is marked done on the developer's decision (2026-12-15), accepted on the developer's manual test ("filters work"). No reviewer pass was run for it. Its deferred scope and e2e checks are on the combined test pass list (see Open decisions).
- Feature 08 (Ownership & Reassignment) is marked done on the developer's decision (2026-12-16), after an orchestrator code check with no blockers. No manual test results were reported, and no reviewer pass was run (see Open decisions). This completes Phase 2.
- Feature 09 (lead sources and tags) is marked done on the developer's decision (2026-12-16), after the developer's manual test, three change requests that were built, and the developer's reply "09 is done". One invariant-reviewer pass with no blockers; one note (direct `EntityTag` writes in accounts and contacts) is deferred to feature 10. Per-item manual results were not reported. Its DB, e2e and race checks are not run (see Open decisions).
- Feature 10 (Leads) is done based on the developer's CRUD check and approval to move on. The board view added on 2026-12-16 was reviewed with feature 12 (no blockers; all findings fixed) and the developer reported testing it on 2026-12-16 (no per-item results).
- Feature 11 (Lead Conversion) is marked done on the developer's decision (2026-12-16). New companies and contacts keep the lead's assignee. Its database, e2e and concurrency checks are not run.
- Feature 12 (Pipelines & Stages) is marked done on the developer's decision (2026-12-16), after the developer's test of Deal stages and the leads board. One invariant-reviewer pass with no blockers. Its database, e2e, concurrency and browser checks are not run (see Open decisions).
- Feature 13 (Deals) is marked done on the developer's decision (2026-12-17): "13 is done start 14". One invariant-reviewer pass with no blockers; its fixes were not re-reviewed. Its database trigger check (DELETE on `DealStageHistory`), `test:db`, e2e, concurrency and browser checks are not run (see Open decisions).
- Feature 11a (undo conversion) is marked done on the developer's test ("undo is done", 2026-12-17), with the validation and one reviewer pass recorded in its 2026-12-17 entry. Its `test:db`, e2e and concurrency checks are not run.
- Leads and deals UI round (2026-12-17; not a build-plan feature): StepPath, DatePicker, PhoneInput everywhere, convert dialog redesign (deal always created), lead status JUNK. One invariant-reviewer pass: no blockers, all findings fixed (see its entry; the fixes were not re-reviewed).
- Feature 14 (Activities & Timeline) is marked done on the developer's decision (2026-12-17): "14 is done". One invariant-reviewer pass with no blockers; one nit left open (two components in `ActivityEntry.tsx`), and the post-plan layout changes were not re-reviewed. Its `test:db`, e2e and concurrency checks are not run (see Open decisions).
- Feature 15 (Follow-ups) is marked done on the developer's test and confirmation (2026-12-17). One invariant-reviewer pass with no blockers; 4 should-fix, all fixed; four open review items are listed under Open decisions. `test:db`, e2e, concurrency and the dev seed are not run (see Open decisions).
- Feature 16 (Attachments) is marked done on the developer's decision (2026-12-17): the developer was given the manual test list and replied "commit". One invariant-reviewer pass with no blockers; 4 should-fix, all fixed. No per-item manual results were reported. Its `test:db`, e2e, concurrency and real-client checks are not run (see Open decisions).
- Feature 17 (Reminder Engine Core) is marked done on the developer's test ("it is working", 2026-12-18). One invariant-reviewer pass with no blockers; a second `CLIENT_URL` provider is left open. Its `test:db`, e2e, concurrency and real SMTP checks are not run (see Open decisions).
- Feature 18 (Service Catalog & Packages) is marked done on the developer's test (2026-12-19: working, no per-item results). One invariant-reviewer pass on the commit with no blockers; 2 should-fix and 4 nits, all fixed (not re-reviewed). Its `test:db`, e2e and concurrency checks are not run (see Open decisions).
- Feature 19 done (pending the developer's manual test).
- 19a built, [~] pending DB tests and the developer's manual test.
- Feature 19b (online quotation link, e-signature and Stripe payment) is [x] (2026-12-21). Part A (link, public page, signature, signed copies) is built and committed as `00ef454`. Part B (Stripe payment) is built and committed as `6bb3c10` (2026-12-21); the developer's sandbox test worked, with no per-item results. Closed the same day: a second reviewer pass confirmed the blocker and all other findings closed (one new nit, fixed, with no spec of its own), and the server compile (`tsc -p tsconfig.build.json`, to another folder) and the client build passed.
- Feature 20 (proforma invoices) is [~] (2026-12-21, Part B recorded 2026-12-22). Part A is committed as `be0142f` and built and verified on the dev DB and in the browser, with the gaps listed in its 2026-12-21 entry. Part B (online link, Stripe payment on the proforma, automatic first proforma after online acceptance, end of payment on quotations) is built and recorded in its 2026-12-22 entry, but stays [~]: the reviewer's blocker fix has not been re-reviewed and the server build was not reported. Part A must not go live without Part B.
- Superseded on 2026-12-22: feature 20 is `[x]` and feature 21 is `[x]`; the next feature is 22 (see the Next line above). Feature 19a is still [~].

## Open decisions

- Final product name
- Phone default country. (Answered and removed from this list: default currency is AED, from the `CURRENCY` setting, feature 13 plan section 9 Q5, 2026-12-16.)
- Whether a public lead-intake endpoint (web form) is in v1
- Exact UAE VAT/tax-invoice rules for invoice timing and content (confirm with the firm's accountants)
- Which proforma and invoice template layout and numbering formats to use (quotation layout and numbering were decided in feature 19)
- Feature 19 quotation template sign-off with the firm's accountants (PDF layout, default terms, numbering), before the first real quotation goes out
- Feature 19 font files (closed 2026-12-21): `NotoSans-Regular.ttf`, `NotoSans-Bold.ttf` and `OFL.txt` are in `server/assets/fonts/`. The earlier note that they were missing is out of date.
- Feature 16 go-live list, before the first real client document goes in: (1) `STORAGE_PATH` is a private folder on an encrypted disk; (2) that folder is backed up daily, after the database backup; (3) the proxy in front of the server accepts 11 MB uploads; (4) one server only, because a second server would not see the folder.
- Feature 16 additions to the combined test pass (before real data goes in): the deferred list in plan 16 section 7 (every attachment route per built-in role and scope; other-tenant and wrong-record ids; the `Attachment_one_home` check; response headers; the races in section 5.5; the clean-up job with two servers; an upload of exactly 10 MB); the plan 16 section 7 unit specs not confirmed above; `test:db` and e2e for attachments; real concurrency; a real client against a real server; a real PDF in preview; a real phone camera, HEIC and iPhone download. The scripted run covered a lost commit answer, a full disk and the 100-file limit, but not as automated tests.
- Feature 17 go-live, before the first reminder email goes out: `SMTP_*` must be set. Without it, emails are skipped and the in-app message still arrives. Only one server runs the reminder job, as for the file clean-up job. Two servers are not tested.
- Feature 17 additions to the combined test pass (before real data goes in): the deferred list in plan 17 section 7 (every reminder and notification route per built-in role; other-tenant ids for rules and notifications; the database checks; two servers taking events at once; a crash between send and the `SENT` write; real time over midnight and a daylight-saving change; a few thousand open follow-ups); `test:db` and e2e for reminders and notifications; the plan 17 section 7 unit specs, which were not itemised; the manual list in plan 17 section 7, with per-item results.
- Feature 17 open items: the second `CLIENT_URL` provider in `server/src/reminders/reminders.module.ts`; a new manager gets manager reminders only after a follow-up changes; an email can arrive twice after a crash at the wrong moment (accepted); `bullmq`, `@nestjs/bullmq` and `ioredis` are installed and unused.
- Feature 17 follow-up, not yet in `build-plan.md`: "you were given a lead, company or follow-up" messages come with the real-time (WebSocket) notifications feature (developer, 2026-12-18).
- Feature 11, unanswered: should coloured badges also be used for company statuses?
- Feature 11, unanswered: should a lead's tags be copied to the new company and contact on conversion?
- Feature 01 plan questions still open, non-blocking: permission modules for pipelines, audit log, dashboard and templates; `Company.timezone`; server tsconfig not strict; UUID and timestamptz conventions. Source: `context/plans/01-database-schema.md` section 9. (Answered and removed from this list: password policy, resolved in feature 02; client `src/` layout, resolved in `CLAUDE.md` on 2026-12-14; `Team.managerId` required and single `name` field, resolved in feature 04 on 2026-12-14; lead sources and tags permission, resolved in feature 09 on 2026-12-16 as `LEADS.configure`.)
- Feature 04 follow-ups: a searchable team picker is needed if there are more than 100 teams (the API cap today).
- Stray empty migration `20261214073631_init_company_users_roles` is applied. Removing it needs a DB reset.
- Commit the shadcn client scaffold separately from features 01 and 02.
- Move SMTP config from `SMTP_*` env vars to a MAIL Setting (deferred from feature 02a, Q9).
- Cleanup job for expired reset tokens and expired or revoked refresh sessions.
- Combined test pass on permissions/scope and money, offered by the developer (2026-12-14), before real staff or client data goes in. Scope: write plan 03 §7 unit specs `permission.guard.spec.ts` and `owner-scope.spec.ts`; run `server/test/roles.e2e-spec.ts` and `server/test/owner-scope.e2e-spec.ts`; run the 02a DB suites; run the full `npm run test:db`. Guard tests for each built-in role and each scope (Own / Team / Company) are still missing. Also (feature 04): update `server/test/roles.e2e-spec.ts` and `server/test/seed.e2e-spec.ts` for the ROLES lock (ROLES not configurable, Super Admin only), and write the feature 04 tests (deactivated user cannot log in; team scope resolves correctly). Feature 05 has no automated tests either.
- Prettier drift cleanup: 12 older client files are not prettier-formatted (for example `LoginForm.tsx` and `ResetPasswordForm.tsx`). Formatting only. Run prettier on them in a separate commit.
- Feature 05 follow-up: `DashboardPlaceholder` keeps `max-w-xl` until feature 26 replaces it with the real dashboard.
- Feature 06 additions to the combined test pass (before real data goes in): accounts scope and archive e2e; the concurrent edit and archive race; company name, TRN and tag normalizer specs; domain uniqueness; parent loops; country default; phone validation through the API; permission and scope tests for the Companies routes.
- Run the 02a DB e2e suites (`password-reset.e2e-spec.ts`, `password-reset-units.e2e-spec.ts`) at the Phase 1 end-of-phase full `test:db` run.
- Fix the refresh-session revoke race (pre-existing from 02, carried into 02a): lock the user row in `changePassword` and reset so a concurrently rotated session cannot be missed.
- Delete the Prisma 8 skill folders in `server/` (`.agents`, `.claude`, `.cursor`, `.devin`).
- Feature 07 additions to the combined test pass (before real data goes in): contact scope per role; primary races (re-sending primary while it is being replaced, and moving a contact while it is being made primary); DB constraints (partial unique index, CHECKs, `EntityTag` exactly-one CHECK); simultaneous tag edits; archive and unarchive by role; Companies regression after the shared code moved; `test:db` and e2e for contacts.
- Feature 07a additions to the combined test pass (before real data goes in): multi-value filters never widen Own or Team scope; `accountIds` without `ACCOUNTS.view` returns nothing; `noAccount` together with `accountIds`; `test:db` and e2e for the multi-value params.
- Feature 08 additions to the combined test pass (before real data goes in): the deferred list in plan 08 section 7 (routes per role and scope, hidden ids, new owner rules, contacts moved with a company, hand-over over several batches, races and deadlock retry, audit rollback and append-only triggers, no secrets in payloads, hidden company names in History). `server/test/helpers/db.ts` clean-up must be updated first, because `AuditLog` blocks deleting users and companies.
- Feature 09 additions to the combined test pass (before real data goes in): the deferred list in plan 09 section 7 (every new route per role and scope, other-tenant ids, races and the deadlock retry, merge where a record has both tags, source limits and database checks, a new tag name without `LEADS.configure`, the seed, `test:db` and e2e). Feature 10 moved company, contact and lead tag links into `TagsService.replaceLinks`.
- Feature 12 additions to the combined test pass (before real data goes in): `test:db` and e2e for pipelines and stages; real concurrent requests for stage reorder and remove; real concurrent moves on the leads board; a browser pass of the stage table and the board.
- Feature 13 additions to the combined test pass (before real data goes in): the deferred list in plan 13 section 7 (routes per role and scope, other-tenant ids, all database checks and triggers, including the DELETE on `DealStageHistory`, move against remove-stage races, two admins changing currencies at once, two moves at once, conversion rollback, hand-over of many deals); `test:db` and e2e for deals and settings.
- Feature 08: the audit log keeps old and new values, personal details included, and cannot be edited. Decide how to handle a client's data erasure request before real data goes in.
- Feature 07 known limits, to revisit: the generic 409 for unrecognised unique conflicts; phone-like search covers phones only; the generic "Selected company" chip label after a reload.
- Phase 3 (when reached): Meta lead-ads intake and inbound webhooks, modelled on the vistamanage leads module. Developer reminder, not yet in `build-plan.md`.
- Feature 14 additions to the combined test pass (before real data goes in): the unit specs in plan 14 section 7 (`timeline-page`, `activity-access`, `company-time`, `audit`) are not itemised in the record; every timeline and activity route per role and scope; other-tenant ids; the database checks, including `Activity_one_home`; the races listed in the 2026-12-17 entry; `test:db` and e2e for activities; the dev seed run on a clean DB.
- Feature 14 open items: split `client/src/components/activities/ActivityEntry.tsx` (two components in one file, a reviewer nit left open); reviewer re-check of the post-plan layout changes (tabs top right, Overview notes panel, deal Lead card).
- Feature 14, answered and kept for later: Service staff cannot add entries to companies or contacts, because only people who can edit a record can add them (plan 14, section 9, question 1). Revisit in feature 24, when Service staff get their own client work.
- Feature 15 open items: after a lead goes back to New with the plan switched off, its one remaining step can wrongly count as a finished plan (fix before the combined pass); a 24rem column stays empty for a reader with neither TASKS nor ACTIVITIES view; the outcome buttons are disabled only while saving; the hidden "Added by" column is not in the plan.
- Feature 15 additions to the combined test pass (before real data goes in): the deferred list in plan 15 section 7 (every follow-up route per built-in role and scope; other-tenant ids; the database checks, including `FollowUp_one_open_step`; starting a plan without `TASKS.create`; hidden records in responses and search; late finishing on a real clock; races for status against status, finish, archive, convert, undo, reassign and handover); `test:db` and e2e; `seed-dev-follow-ups.ts` on a clean DB; and the plan 15 section 7 unit specs.
- Feature 18 additions to the combined test pass (before real data goes in): the deferred list in plan 18 section 7 (every catalog and deal-link route per built-in role and a custom role, including a custom role with `DEALS.edit` and no `CATALOG.view` changing a link; other-tenant ids on every route; the database checks, including the VAT split CHECK, `Deal_one_catalog_item` and the partial unique index on service codes; the races in plan 18 section 5.5; volume at 200 services); `test:db` and e2e for catalog and deal VAT; a spec for the new `deal.updated` catalog-link audit path; a spec for the no-op 400 "Change at least one field" on a service or package; the rolled-back dev DB run in plan 18 section 7; `seed/catalog.ts` on a clean DB.
- Feature 19 additions to the combined test pass (before real data goes in): the guard and scope list in plan 19 section 7 (every quotation and settings route per built-in role and a custom role; other-tenant ids; a deal reassigned with quotations; the reminder recipients without access); a manual or browser test with per-item results (not yet run); a real SMTP send; `test:db` and e2e beyond the 29 quotation e2e tests (undo conversion refused for a deal with a quotation; catalog delete refused "on N quotations"); concurrent creates and send against revise or accept; the seed's catalog-line branch on a clean DB; the roles DB suite after the `test/helpers/app.ts` change; the 403 on resend seen once in an early run (not reproduced); a re-review of the post-review fixes.
- Feature 19a combined test pass (before real templates or quotations go out): `npm run test:db` for `test/quotations.e2e-spec.ts` and `test/quotation-templates.e2e-spec.ts`; the opt-in Chromium smoke test `src/pdf/chromium.int-spec.ts` (`test/jest-pdf.json`, no npm script yet); the template-create lock (`${companyId}:quotation-templates`) under concurrency; a re-review of the 19a review fixes.
- Feature 19a: the firm's confirmation of the brand colours #1E9E4F and #0B3D5C (sampled by eye, developer decision 2026-12-19).
- Feature 19b Part B go-live, before a real client pays: a live restricted key with Checkout Sessions write; a live webhook endpoint with the three events and its secret; `NODE_ENV=production`; plus the Part A go-live list (see `progress-tracker.md`, 2026-12-21 Part A).
- Feature 19b Part B additions to the combined test pass (before real money goes in): real concurrency on two database connections for starts and webhooks; two servers; live keys; a real bank-delayed payment method; `npm run test:db` for payments; the `replace` link path spec.
- Feature 19b Part B, open: refunds are made in the Stripe dashboard and do not show in the app; a paid quotation with an issue keeps the Paid badge (the detail page shows the warning); Won (features 21 and 22) must use only PAID, live, issue-free `OnlinePayment` rows.
- Feature 20 Part B open items (2026-12-22; the re-review and the server build report are closed, see the Feature 20 closure entry): real Stripe and real SMTP not tested for Part B; the staff link buttons (create, replace, turn off) not clicked in a browser; the document squeezed to about a third of the width in the Chrome DevTools iPhone preview, not reproduced in headless Chrome and to be checked on a real phone; a send takes about 20 s on the remote dev DB; migration B2 and the `/q/return` deletion wait until every server runs Part B and no quotation checkout is OPEN (until then `prisma migrate diff` shows one expected difference); quotations accepted before Part B need a proforma made by staff; the Part B combined test pass: `npm run test:db` for payments and proformas, real concurrency, two servers, live keys, and the plan 20 section 7 Part B unit specs (not itemised in the record).
- Feature 20 Part A open items: the quotation header has no "unsaved changes" guard (reviewer should-fix, not fixed; the fixes were not re-reviewed). Part A must not go live without Part B. The developer's manual test of Part A is not reported.
