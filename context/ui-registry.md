# UI Registry

Record each composed application pattern here after it is built, so later sessions reuse it instead of reinventing it. Use this template per entry:

```
### ComponentName

Files: `client/components/<area>/ComponentName.tsx`
Last updated: YYYY-MM-DD

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | |
| Primary text | |
| Secondary text | |
| Spacing | |
| Interactive states | |
| Feedback | |
| Accent | |

**Pattern notes:** when to use it, what it composes, what not to change.
```

## Planned patterns (register when built)

- `AppShell` — sticky header, sidebar, mobile bottom nav
- `DataTable` — paginated, sortable, filterable list with bulk-action bar
- `OwnerSelect` — scoped user combobox with server search
- `StatusBadge` — maps lead/deal/task state to `status-*` tokens
- `DuplicateWarning` — inline matching-record panel for create forms
- `ActivityTimeline` — shared timeline for lead/contact/account/deal
- `QuickLogDialog` — log call / meeting / note + optional follow-up task
- `DealBoard` / `DealCard` — kanban with list-view fallback
- `ConvertLeadDialog` — account/contact match picker + optional deal
- `KpiCard`, `FunnelChart`, `ForecastChart`
- `PackageCard` / `PackageComparison` — included/not-included service lists per interval
- `QuotationEditor`, `LineItemsTable`, `DocumentStatusBadge`
- `OnboardingWizard` — billing mode, interval, services
- `BillingCycleTable`, `RecordPaymentDialog`, `AttachTaxInvoiceDialog`
- `ServiceCycleBoard`, `ReminderRuleDialog`, `MoneyText`
