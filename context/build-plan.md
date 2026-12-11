# Build Plan

## Core Principle

Full page UI and its real data path are built together whenever the Prisma model exists. Seed representative development records, expose them through the matching NestJS module, and consume them through RTK Query before presenting the page for review. Mock-only screens require explicit developer approval. Every feature must be visible and testable before moving to the next. No invisible backend phases.

Status markers: `[ ]` not started, `[~]` in progress, `[x]` done and verified. Verification evidence goes in `progress-tracker.md`.

---

## Phase 1 — Foundation

Implementation order: Database schema → Auth → Roles & permissions → Users & teams → App shell.

### 01 Database Schema
- Prisma schema for Company, User, CompanyRole, RolePermission, RefreshSession, Team plus initial migration and idempotent seed (four built-in roles, admin user from env)
- [ ] Done

### 02 Auth
- **Backend:** `POST /auth/login`, `/auth/refresh`, `/auth/logout`, `GET /auth/me`, password change; Passport JWT, global `JwtAuthGuard`, `@Public()`, bcrypt, rotating hashed refresh sessions in httpOnly cookies
- **Frontend:** login page, `authApi`, `authSlice`, `/auth/me` rehydration, protected layout
- **Test:** login → reload keeps session → refresh rotates → logout revokes
- [ ] Done

### 03 Roles & Permissions
- **Backend:** `roles` module, `PermissionGuard`, `@RequirePermission`, `ownerScope()` helper, permission matrix CRUD (Super Admin)
- **Frontend:** `/settings/roles` matrix editor, `PermissionGate`, permission-aware navigation
- **Test:** guard tests for each built-in role and each scope (Own / Team / Company)
- [ ] Done

### 04 Users & Teams
- **Backend:** `users` module — create/deactivate users, assign role and team, set team manager
- **Frontend:** `/settings/users` list + dialogs
- **Test:** deactivated user cannot log in; team scope resolves correctly
- [ ] Done

### 05 App Shell
- Sticky header, sidebar, mobile bottom nav, skip link, theme tokens, `AppShell` registered in `ui-registry.md`
- [ ] Done

---

## Phase 2 — Accounts & Contacts

### 06 Accounts
- Model + `accounts` module + `/accounts` list/detail; normalized domain uniqueness, duplicate warning, tags, archive
- [ ] Done

### 07 Contacts
- Model + `contacts` module + `/contacts` list/detail; link to account, normalized email/phone, duplicate warning
- [ ] Done

### 08 Ownership & Reassignment
- Reassign endpoint (single/bulk), `OwnerSelect`, audit log writer (`audit` module) used by all later features
- [ ] Done

---

## Phase 3 — Leads

### 09 Lead Sources & Tags
- Settings pages and APIs
- [ ] Done

### 10 Leads
- CRUD, statuses, filters, duplicate check against leads/contacts/accounts, default-owner assignment
- [ ] Done

### 11 Lead Conversion
- Transactional conversion to Account + Contact (+ optional Deal later hooks), match picker, idempotency test
- [ ] Done

---

## Phase 4 — Pipeline & Deals

### 12 Pipelines & Stages
- Configurable stages (default: Proposal → Negotiation → Awaiting Payment → Won / Lost), probability, WON/LOST types; converted deals start at the first stage
- [ ] Done

### 13 Deals
- CRUD, kanban + list, stage history, lost reason; lead conversion option to create a deal
- [ ] Done

---

## Phase 5 — Activities, Tasks, Lead Follow-up

### 14 Activities & Timeline
- [ ] Done

### 15 Tasks & Lead Follow-ups
- Tasks, `nextFollowUpAt` on leads, follow-up scheduling dialog, `/tasks` views
- [ ] Done

### 16 Attachments
- [ ] Done

---

## Phase 6 — Reminder Engine (before any reminder-dependent feature ships)

### 17 Reminder Engine Core
- `ReminderRule`/`ReminderEvent`, planner, BullMQ dispatcher, `InAppChannel`, `EmailChannel` via `MailService`, resolver interface, send-time revalidation, `/settings/reminders` UI
- First subjects: `LEAD_FOLLOW_UP`, `TASK_DUE`
- **Test:** rule edit affects only pending events; duplicate planning creates no duplicates; completed subject is skipped
- [ ] Done

---

## Phase 7 — Catalog & Quotations

### 18 Service Catalog & Packages
- Services, packages, interval prices; settings UI
- [ ] Done

### 19 Quotations
- Items from catalog/packages, server-side totals, VAT setting, versions, PDF, email send, statuses, expiry reminders
- [ ] Done

### 20 Proforma Invoices
- From quotation or deal, own numbering, PDF, send
- [ ] Done

---

## Phase 8 — Billing

### 21 Onboarding & Engagements
- Quotation accepted → deal to Awaiting Payment → onboarding wizard: one-time vs recurring, monthly/quarterly/yearly, services, billing contacts; creates Engagement (PENDING) + first BillingCycle
- `clients` module + `/clients` list/detail: onboarded accounts only (ACTIVE / PAUSED / CHURNED), Overview and Engagement tabs; Billing tab filled in 22, Services tab in 24
- [ ] Done

### 22 Billing Cycles, Payments, Tax Invoice Attach
- Cycle generation job, record payments (partials), attach Tally tax invoice (manual), email invoice, receivables views
- First payment activates the engagement and account and moves the deal to WON automatically
- **Test:** manual move to WON with no payment is rejected; first payment produces exactly one WON history row even if recorded twice
- [ ] Done

### 23 Payment Reminders
- `PAYMENT_DUE` / `PAYMENT_OVERDUE` subjects; client + owner + reporting manager + admin recipients
- [ ] Done

---

## Phase 9 — Client Services

### 24 Client Services & Service Cycles
- Assign services to clients, generate cycles, `/services` board, status workflow
- [ ] Done

### 25 Service Reminders
- `SERVICE_DUE` / `SERVICE_OVERDUE` with escalation per rules; document-request reminder to client
- [ ] Done

---

## Phase 10 — Insight & Hardening

### 26 Dashboard & Reports
- Role-aware dashboards, receivables ageing, service compliance, conversion funnel, revenue
- [ ] Done

### 27 Global Search, CSV Import/Export, Audit Log Viewer
- [ ] Done

### 28 Hardening
- Auth rate limiting, security headers, backups, role e2e smoke tests, accessibility pass, deployment notes
- [ ] Done
