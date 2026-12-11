# Progress Tracker

Newest entries first. Each entry: date, what changed, validation performed (tests, TypeScript, lint, builds, manual checks), and anything not verified.

## Template

```
## YYYY-MM-DD - Short title

- What was built/changed and which files/modules it touched.
- Decisions made and why (only non-obvious ones).
- Validation: tests run, typecheck/lint/build results, manual checks. State explicitly what was NOT verified.
```

## Current status

- Context documents drafted and revised for the finance client lifecycle (quotation, proforma, Tally invoice attach, recurring billing, services, reminder engine). No application code yet.
- Next: Phase 1, feature 01 — Database Schema (see `build-plan.md`).

## Open decisions

- Final product name
- Default currency and phone default country
- Whether a public lead-intake endpoint (web form) is in v1
- Exact UAE VAT/tax-invoice rules for invoice timing and content (confirm with the firm's accountants)
- Which quotation/proforma/invoice template layout and numbering formats to use
- Default reminder rule set (offsets, recipients) to seed
- Attachment storage: local VPS disk vs S3-compatible bucket
