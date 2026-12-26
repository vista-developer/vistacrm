# Project Overview

> Working name: **Vista Client Platform** (CRM + client lifecycle + billing reminders). Replace with the final product name — search/replace throughout `context/`.

## About the Project

A full-stack platform for a finance, tax and accounting services firm. It manages the whole client lifecycle: capture and follow up leads, qualify them, send quotations and proforma invoices, record payment, attach the tax invoice issued from Tally, onboard the client, assign the recurring services they bought (accounting, VAT filing, corporate tax, etc.), and remind both the client and the internal team about payments and service deadlines.

It serves **existing clients and future clients**. A CRM is the front half (leads → deal); the back half (engagements, services, billing cycles, reminders) is what makes it a client-management platform rather than a plain CRM.

The system is permission-aware throughout. Each user has exactly one company role; that role owns the module permissions and data scope (Own, Team, Company). Users also have a reporting manager used for escalation reminders.

---

## End-to-End Process

```
LEAD   New → Attempted to contact (ATC) → Contacted → Qualified ──convert──▶ Account (PROSPECT) + Contact + Deal
                                       ↘ Unqualified (ends as a lead)                     │
DEAL   Proposal ── Quotation (draft → sent → accepted / rejected / expired)               │
          │         revisions in Negotiation create new quotation versions
          │ quotation accepted
       Awaiting Payment ── Onboarding wizard: Engagement (PENDING), ONE_TIME or RECURRING
          │                (MONTHLY / QUARTERLY / YEARLY), client services, first Billing Cycle
          │                Proforma Invoice (optional, sent for payment against that cycle)
          │ first payment recorded (manual, with proof)
       Won ── Deal WON automatically, Engagement ACTIVE, Account ACTIVE (now a client)
          │   Tax Invoice from Tally attached manually at any time (optionally emailed)
          ▼
       Billing cycles → payment reminders (client + owner + reporting manager + admin)
       Service cycles → deadline reminders (per admin-configured rules)
       Lost (from any open stage, reason required)
```

This mirrors the standard CRM sales flow used by tools such as Zoho: lead conversion creates the contact/account/deal, quotes are sent against the deal, and a pro-forma document can be issued before the final invoice. A common pattern is to turn an accepted quote into a pro-forma invoice and convert it to the final invoice later. Here the final tax invoice is produced in **Tally**, so the platform stores it (manual attach in v1) instead of generating it.

---

## Company Roles

| Role          | Can do                                                                                                        |
| ------------- | ------------------------------------------------------------------------------------------------------------- |
| Super Admin   | Full access — company settings, roles/permissions, reminder rules, all modules                                |
| Admin         | Manage catalog (services, packages), pipelines, reminder rules (`REMINDERS.configure`, the only seeded role with it; Super Admin bypasses), all clients, billing, reports |
| Manager       | Records owned by their team and reporting line; receives escalation reminders (when that rule is switched on); can view reminder rules, not change them; approves nothing financial |
| Sales / Account Executive | Own leads, deals, quotations, clients; records payments and attaches invoices for own clients if permitted |
| Accountant / Service Staff | Works assigned service cycles (VAT filing etc.), uploads documents, no pricing access                 |

Built-in roles are seeded defaults. Roles & Permissions are managed by the Super Admin only (developer decision, 2026-12-14): the Super Admin can add roles and configure `View`, `Add`, `Edit`, `Delete`, `Import`, `Export`, `Assign`, `Send`, `Configure` per module with Own / Team / Company scope. Every user has one role and one optional reporting manager. The API is the source of truth for permissions; UI checks are presentation only.

---

## Pages

```
/login
/dashboard                      → Role-aware overview
/leads, /leads/[id]             → Leads, follow-ups, convert
/deals, /deals/[id]             → Pipeline board + list; quotation/proforma/payment/invoice tabs
/quotations                     → All quotations with status
/companies, /companies/[id]     → All outside companies (prospects + clients): contacts, deals, timeline (labelled "Companies"; API and model are Account)
/clients, /clients/[id]         → Onboarded clients only (accounts ACTIVE / PAUSED / CHURNED): overview, contacts, engagement, services,
                                  billing cycles, documents, timeline
/contacts, /contacts/[id]
/billing                        → Billing cycles: due, overdue, paid; payments; proforma; tax invoices
/services                       → Service cycles board (VAT filing due this month, etc.), by assignee
/follow-ups                     → Follow-ups
/reports                        → Funnel, revenue, receivables ageing, service compliance
/settings                       → Grouped cards linking to every settings page the person may open (feature 28f)
/settings/pipelines             → Pipelines and stages
/settings/services              → Service catalog and packages
/settings/reminders             → Reminder rules (who, when, what channel); follow-ups only until features 19, 23, 25 add subjects
/settings/templates             → Quotation / proforma / email templates
/settings/lead-sources          → Lead sources and their order
/settings/tags                  → Tags: names, colours, merge, delete
/settings/users, /settings/roles, /settings/company (VAT rate, currency, bank details, branding)
/profile
```

Navigation is role-aware: Dashboard, Leads, Accounts, Contacts, Deals, Clients, Billing, Services, Follow-ups, Reports, Settings. Mobile uses a fixed bottom navigation for primary destinations with a Menu drawer for the rest.

---

## Core User Flows

### Lead follow-up
- Lead has owner, source, status (NEW, ATC = Attempted to contact, CONTACTED, QUALIFIED, UNQUALIFIED, JUNK = never a real customer: spam, wrong details, job seeker, competitor, affiliate, CONVERTED) and `nextFollowUpAt`
- A new lead marked ATC or CONTACTED gets a plan of follow-ups by itself (set in Settings); staff can add their own; reminders for open follow-ups go to the assigned person (and, if that rule is switched on, their reporting manager when overdue) per reminder rules, in the app (header bell) and by email (feature 17)
- Duplicate check on email, phone and company domain before create

### Qualification and conversion
- Qualified lead converts in one transaction into Account + Contact + Deal; existing matches are offered first
- Account starts as `PROSPECT` until the first engagement is activated; from then on it also appears under `/clients`
- **Account** = any outside company (not a user login). **Client** = an onboarded Account. Same record, two views

### Quotation
- Created from a deal: line items from the service catalog or packages (e.g. Starter / Essential / Premium), billing period (monthly / quarterly / yearly), discount, VAT, validity date, terms
- Versioned: revising creates a new version; only one version can be accepted
- Sent by email as PDF; statuses `DRAFT → SENT → ACCEPTED | REJECTED | EXPIRED`
- Quote expiry and "no response" reminders go to the owner

### Proforma invoice (optional)
- Generated from an accepted quotation (or standalone for a deal); sent to the client as a request for payment
- Numbered from its own sequence; clearly marked "Proforma — not a tax invoice"

### Payment and tax invoice
- Payment is recorded manually: amount, date, method, reference, optional proof attachment; supports partial payments
- Tax invoice is issued in **Tally**. The team attaches the PDF and enters invoice number, date, amount and VAT; the system links it to the billing cycle and optionally emails it to the client
- The invoice attachment can also be added manually at any time, independent of proforma/payment order
- Future: a Tally integration adapter can replace manual attach without changing the data model

### Deal stages
- Default pipeline: **Proposal → Negotiation → Awaiting Payment → Won / Lost**. A converted deal starts at Proposal
- Proposal: quotation created and sent. Negotiation: client asks for changes, revisions are new quotation versions
- Accepting a quotation moves the deal to **Awaiting Payment** and opens onboarding
- Recording the **first payment** moves the deal to **Won** automatically; Won is never set by hand while no payment exists
- Lost can be chosen from any open stage and requires a lost reason

### Onboarding (quotation accepted)
- Accepting a quotation opens an onboarding wizard: confirm client details, choose **one-time** or **recurring**, choose recurrence **monthly / quarterly / yearly**, set start date, amount, billing contacts, and select the client's services
- Creates the Engagement as `PENDING`, its Client Services and the first Billing Cycle, so the first payment has somewhere to land and payment reminders can run
- First payment recorded → Engagement `ACTIVE`, Account `ACTIVE`, Deal `WON`; Service Cycles are generated and service reminders scheduled from then on

### Recurring billing
- Each billing cycle has a due date, amount, and status `UNPAID | PARTIAL | PAID | WAIVED`
- Next cycles are generated ahead of time by a scheduled job; changing the engagement updates future (unpaid, unissued) cycles only
- Payment reminders go to the **client billing contacts** and internally to the **lead/account owner, reporting manager and admin**, per rule (e.g. 7 days before, on due date, 3 and 7 days overdue)

### Client services and compliance reminders
- Service catalog defines services (Accounting, VAT Registration, Quarterly VAT Filing, Corporate Tax Registration, Annual Corporate Tax Return, AML Registration, WPS Payroll, Transfer Pricing Analysis, …) with default frequency and default reminder rules
- Client services are selected per client; each generates service cycles with due dates (e.g. VAT return per quarter)
- Reminders go to the assigned staff member and escalate to the manager/admin per rule; clients can be reminded to send documents
- Service cycle status: `PENDING → IN_PROGRESS → SUBMITTED/FILED → COMPLETED`, or `OVERDUE`

### Dashboard
- **Admin:** new leads, conversion, pipeline value, receivables due/overdue, upcoming service deadlines, revenue this month
- **Manager:** team follow-ups overdue, team receivables, team service deadlines
- **Sales:** my follow-ups today, my open deals/quotes awaiting response
- **Service staff:** my service cycles due this week / overdue

---

## Data Architecture (high level)

- Core CRM: `Lead`, `Account` (any outside company; a client once onboarded), `Contact`, `Deal`
- Sales documents: `Quotation` (+ items, versions), `ProformaInvoice` (+ items)
- Money: `BillingCycle`, `Payment`, `TaxInvoice` (record of the Tally invoice + file)
- Delivery: `Engagement`, `ClientService`, `ServiceCycle`
- Catalog: `Service`, `ServicePackage`, `ServicePackagePrice`
- Cross-cutting: `ReminderRule`, `ReminderEvent`, `Notification`, `Activity`, `FollowUp`, `Attachment`, `AuditLog`
- Everything is company-scoped and, for owned records, owner-scoped

---

## Features In Scope (v1)

- Auth, users, teams, reporting manager, custom roles and permissions
- Leads with follow-up reminders, duplicate detection, conversion
- Accounts (all companies), contacts, deals with pipeline board; Clients view of onboarded accounts
- Service catalog and packages (monthly / quarterly / yearly pricing)
- Quotations (versioned, PDF, email, status tracking), proforma invoices
- Payments (manual), tax invoice attach (Tally), invoice emailing
- Engagements: one-time or recurring, billing cycles, client services, service cycles
- Configurable reminder engine (in-app + email) for follow-ups, quotes, payments, services
- Activities, follow-ups, attachments, notes, audit log
- Dashboard, receivables and service reports, CSV import/export, global search

## Features Out of Scope (v1, designed for later)

- Tally API integration (adapter interface exists; manual attach in v1)
- Automatic matching of online payments to billing cycles (feature 22). Paying an accepted quotation online with Stripe is in scope since feature 19b (developer decision, 2026-12-21)
- Client self-service portal (data model keeps billing contacts and documents ready for it)
- WhatsApp/SMS channels (channel interface exists; in-app + email in v1)
- Two-way email/calendar sync. (Signing a quotation online is in scope since feature 19b, developer decision, 2026-12-19)
- Multi-company, multi-currency conversion, native mobile app

---

## Success Criteria

- A rep schedules a follow-up and gets reminded without using any external tool
- Quotation → accepted → proforma → payment → Tally invoice attached is traceable on one deal/client page
- Recurring clients never miss a payment reminder; owner, reporting manager and admin see overdue receivables
- Every service deadline has an assignee and a scheduled reminder
- Adding a new service type, reminder subject, document type or channel requires configuration or one new module — not changes across the codebase
- Every role sees exactly what it should — verified by guard and scope tests
- UI uses only the installed shadcn components and existing theme
