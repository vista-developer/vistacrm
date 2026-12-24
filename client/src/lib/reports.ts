import {
  Agreement01Icon,
  Alert02Icon,
  CheckmarkCircle02Icon,
  Clock01Icon,
  Invoice01Icon,
  MoneyReceive02Icon,
  Task01Icon,
  UserAdd01Icon,
  UserCheck01Icon,
  Wallet01Icon,
} from "@hugeicons/core-free-icons";
import { AGEING_BUCKETS, REPORT_MAX_DAYS, SERVICE_OUTCOMES } from "@/lib/constants";
import {
  companyCurrencyFirst,
  hasAmount,
  link,
  STAFF_COLUMN_STATUS,
  type FunnelStep,
  type StaffColumn,
  type StatCardSpec,
  type StatDetailLine,
} from "@/lib/dashboard";
import { can } from "@/lib/permissions";
import { formatMoney, PERIOD_SUFFIX } from "@/lib/money";
import type {
  AgeingBucket,
  MeResponse,
  MoneyReport,
  PermissionModule,
  PermissionScope,
  ReportLinks,
  SalesReport,
  ServiceOutcome,
  ServiceOutcomeCounts,
  ServiceWorkReport,
} from "@/types";

// ---------------------------------------------------------------------------------------------
// Periods. Pure; dates are company days "YYYY-MM-DD" and never go through a local time zone.
// ---------------------------------------------------------------------------------------------

export type ReportPeriod = { from: string; to: string };

export const REPORT_PRESETS = [
  "THIS_MONTH",
  "LAST_MONTH",
  "THIS_QUARTER",
  "LAST_QUARTER",
  "THIS_YEAR",
  "LAST_YEAR",
  "LAST_12_MONTHS",
] as const;
export type ReportPreset = (typeof REPORT_PRESETS)[number];
export type ReportPresetChoice = ReportPreset | "CUSTOM";

export const REPORT_PRESET_LABEL: Record<ReportPresetChoice, string> = {
  THIS_MONTH: "This month",
  LAST_MONTH: "Last month",
  THIS_QUARTER: "This quarter",
  LAST_QUARTER: "Last quarter",
  THIS_YEAR: "This year",
  LAST_YEAR: "Last year",
  LAST_12_MONTHS: "Last 12 months",
  CUSTOM: "Custom",
};

const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86_400_000;

/** A real company day as a UTC date, or null. */
function utcDay(day: string): Date | null {
  if (!DAY_PATTERN.test(day)) return null;
  const [y, m, d] = day.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y &&
    date.getUTCMonth() === m - 1 &&
    date.getUTCDate() === d
    ? date
    : null;
}

const dayKey = (date: Date): string => date.toISOString().slice(0, 10);
const firstOfMonth = (year: number, month: number): string =>
  dayKey(new Date(Date.UTC(year, month, 1)));
const lastOfMonth = (year: number, month: number): string =>
  dayKey(new Date(Date.UTC(year, month + 1, 0)));

/** The days a preset covers, worked out from today. */
export function presetRange(preset: ReportPreset, today: string): ReportPeriod {
  const now = utcDay(today) ?? new Date();
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth();
  const quarterStart = month - (month % 3);
  switch (preset) {
    case "THIS_MONTH":
      return { from: firstOfMonth(year, month), to: today };
    case "LAST_MONTH":
      return { from: firstOfMonth(year, month - 1), to: lastOfMonth(year, month - 1) };
    case "THIS_QUARTER":
      return { from: firstOfMonth(year, quarterStart), to: today };
    case "LAST_QUARTER":
      return {
        from: firstOfMonth(year, quarterStart - 3),
        to: lastOfMonth(year, quarterStart - 1),
      };
    case "THIS_YEAR":
      return { from: firstOfMonth(year, 0), to: today };
    case "LAST_YEAR":
      return { from: firstOfMonth(year - 1, 0), to: lastOfMonth(year - 1, 11) };
    case "LAST_12_MONTHS":
      return { from: firstOfMonth(year, month - 11), to: today };
  }
}

/** The preset whose days match, else Custom. */
export function presetOf(period: ReportPeriod, today: string): ReportPresetChoice {
  return (
    REPORT_PRESETS.find((preset) => {
      const range = presetRange(preset, today);
      return range.from === period.from && range.to === period.to;
    }) ?? "CUSTOM"
  );
}

/** Both ends of the period from the URL; without two real days it is This month. */
export function readPeriod(params: URLSearchParams, today: string): ReportPeriod {
  const from = params.get("from") ?? "";
  const to = params.get("to") ?? "";
  if (utcDay(from) && utcDay(to)) return { from, to };
  return presetRange("THIS_MONTH", today);
}

/** The URL patch for a period: This month is the default and leaves no keys. */
export function periodParams(
  period: ReportPeriod,
  today: string,
): { from: string | null; to: string | null } {
  const preset = presetRange("THIS_MONTH", today);
  return period.from === preset.from && period.to === preset.to
    ? { from: null, to: null }
    : { from: period.from, to: period.to };
}

/** Days from the first to the last, both included. */
export function daysInPeriod(period: ReportPeriod): number {
  const from = utcDay(period.from);
  const to = utcDay(period.to);
  return from && to ? Math.round((to.getTime() - from.getTime()) / DAY_MS) + 1 : 0;
}

/** The server's date messages for the picker, said before asking. Null when the period is fine. */
export function periodError(period: ReportPeriod): string | null {
  if (!utcDay(period.from) || !utcDay(period.to)) return "Enter a valid date";
  if (period.to < period.from) return "Choose a date on or after the first date";
  if (daysInPeriod(period) > REPORT_MAX_DAYS) return "Choose a period of up to one year";
  return null;
}

const MONTH_NAMES = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

/** "1 – 24 Dec 2026", "1 Nov – 24 Dec 2026" or "1 Dec 2025 – 24 Dec 2026". */
export function periodText(period: ReportPeriod): string {
  const from = utcDay(period.from);
  const to = utcDay(period.to);
  if (!from || !to) return "";
  const fd = from.getUTCDate();
  const td = to.getUTCDate();
  const fm = MONTH_NAMES[from.getUTCMonth()];
  const tm = MONTH_NAMES[to.getUTCMonth()];
  const fy = from.getUTCFullYear();
  const ty = to.getUTCFullYear();
  if (period.from === period.to) return `${td} ${tm} ${ty}`;
  if (fy === ty && from.getUTCMonth() === to.getUTCMonth()) return `${fd} – ${td} ${tm} ${ty}`;
  if (fy === ty) return `${fd} ${fm} – ${td} ${tm} ${ty}`;
  return `${fd} ${fm} ${fy} – ${td} ${tm} ${ty}`;
}

/** The days of a "YYYY-MM" month that the period covers (the first and last month are cut). */
export function monthInPeriod(month: string, period: ReportPeriod): ReportPeriod {
  const [year, m] = month.split("-").map(Number);
  const first = `${month}-01`;
  const last = lastOfMonth(year, m - 1);
  return {
    from: first < period.from ? period.from : first,
    to: last > period.to ? period.to : last,
  };
}

// ---------------------------------------------------------------------------------------------
// Who may open which tab, and how far each reaches. UX only; the API is the boundary.
// ---------------------------------------------------------------------------------------------

export type ReportTabKey = "sales" | "money" | "services";

export const REPORT_TABS: { key: ReportTabKey; label: string; href: string }[] = [
  { key: "sales", label: "Sales", href: "/reports/sales" },
  { key: "money", label: "Money", href: "/reports/money" },
  { key: "services", label: "Service work", href: "/reports/services" },
];

/** The tabs the reader may open: Reports plus the modules each report reads. */
export function visibleReportTabs(me: MeResponse | undefined): typeof REPORT_TABS {
  if (!can(me, "REPORTS", "view")) return [];
  const sales = can(me, "LEADS", "view") || can(me, "DEALS", "view");
  // Money also needs a Team or Company reach on Billing: an Own reach never sees it.
  const money =
    can(me, "BILLING", "view") &&
    can(me, "DEALS", "view") &&
    (me?.isSuperAdmin === true || me?.permissions.BILLING?.scope !== "OWN");
  const services = can(me, "CLIENT_SERVICES", "view");
  const allowed: Record<ReportTabKey, boolean> = { sales, money, services };
  return REPORT_TABS.filter((tab) => allowed[tab.key]);
}

const SCOPE_RANK: Record<PermissionScope, number> = { OWN: 0, TEAM: 1, COMPANY: 2 };

/** The narrowest reach of Reports and the given modules (the Super Admin reaches the company). */
export function reachOf(
  me: MeResponse | undefined,
  modules: PermissionModule[],
): PermissionScope | undefined {
  if (!me) return undefined;
  if (me.isSuperAdmin) return "COMPANY";
  let narrowest: PermissionScope = "COMPANY";
  for (const mod of ["REPORTS", ...modules] as PermissionModule[]) {
    const scope = me.permissions[mod]?.scope;
    if (!scope) return undefined;
    if (SCOPE_RANK[scope] < SCOPE_RANK[narrowest]) narrowest = scope;
  }
  return narrowest;
}

// ---------------------------------------------------------------------------------------------
// Labels
// ---------------------------------------------------------------------------------------------

export const AGEING_BUCKET_LABEL: Record<AgeingBucket, string> = {
  NOT_DUE: "Not due yet",
  LATE_1_30: "1–30 days late",
  LATE_31_60: "31–60 days late",
  LATE_61_90: "61–90 days late",
  LATE_OVER_90: "Over 90 days late",
};

/** The ageing buckets in order. */
export const AGEING_ORDER: readonly AgeingBucket[] = AGEING_BUCKETS;

// ---------------------------------------------------------------------------------------------
// Links. Every list a report figure opens is built here, from the URL keys the lists read:
//   /leads         layout, added=<from>..<to>, status, owner, source
//   /deals         layout, stage, closed=<from>..<to>, reason, owner
//   /billing       status, due, currency, company, owner
//   /billing/payments      paid=<from>..<to>, currency, company, owner
//   /billing/tax-invoices  issued=<from>..<to>, currency, company, owner
//   /services      layout, due-between=<from>..<to>, outcome, service, who
// A link is null when the figure may not open an exact list (`links.exact` is false) and no one
// person narrows it; the page then shows plain text.
// ---------------------------------------------------------------------------------------------

const range = (period: ReportPeriod) => `${period.from}..${period.to}`;
const joinIds = (ids: string[] | null): string | undefined =>
  ids && ids.length > 0 ? ids.join(",") : undefined;

/** The owner value a link carries: one person, or the report's own ids, or none. */
function ownerFor(links: ReportLinks, personId?: string): string | undefined | null {
  if (personId) return personId;
  return reportOwner(links);
}

/** The owner ids every link carries: none, the ids, or null when no exact list exists (also for an empty set of ids). */
function reportOwner(links: ReportLinks): string | undefined | null {
  if (!links.exact) return null;
  if (links.ownerIds !== null && links.ownerIds.length === 0) return null;
  return joinIds(links.ownerIds);
}

const FUNNEL_STATUS: Record<FunnelStep, string | undefined> = {
  added: undefined,
  contacted: "contacted,qualified,unqualified,converted",
  qualified: "qualified,converted",
  converted: "converted",
};

/**
 * Lead links. `sourceIds` are the page's own source filter, which narrows every lead figure but
 * is not part of `links` (those carry owners only), so each link adds it.
 */
export function salesLinks(
  period: ReportPeriod,
  links: ReportLinks,
  sourceIds: string[] = [],
) {
  const leads = (
    owner: string | undefined,
    status: string | undefined,
    source: string | undefined,
  ) =>
    link("/leads", { layout: "list", added: range(period), status, owner, source });
  const sources = joinIds(sourceIds);
  return {
    funnelStep: (step: FunnelStep) => {
      const owner = ownerFor(links);
      return owner === null ? null : leads(owner, FUNNEL_STATUS[step], sources);
    },
    staffColumn: (column: StaffColumn, personId?: string) => {
      const owner = ownerFor(links, personId);
      return owner === null ? null : leads(owner, STAFF_COLUMN_STATUS[column], sources);
    },
    /** Leads from one source (that source replaces the page's source filter). */
    source: (sourceId: string) => {
      const owner = ownerFor(links);
      return owner === null ? null : leads(owner, undefined, sourceId);
    },
  };
}

export function closedDealsLinks(
  period: ReportPeriod,
  links: ReportLinks,
  stages: { won: string | null; lost: string | null },
) {
  const deals = (stageIds: (string | null)[], personId?: string, reason?: string) => {
    const owner = ownerFor(links, personId);
    const ids = stageIds.filter((id): id is string => id !== null);
    if (owner === null || ids.length === 0) return null;
    return link("/deals", {
      layout: "list",
      stage: ids.join(","),
      closed: range(period),
      reason,
      owner,
    });
  };
  return {
    won: (personId?: string) => deals([stages.won], personId),
    lost: (personId?: string, reason?: string) => deals([stages.lost], personId, reason),
    wonAndLost: () => deals([stages.won, stages.lost]),
  };
}

export function moneyLinks(period: ReportPeriod, links: ReportLinks) {
  const owner = ownerFor(links);
  return {
    received: (currency: string, within: ReportPeriod = period) =>
      owner === null
        ? null
        : link("/billing/payments", { paid: range(within), currency, owner }),
    invoiced: (currency: string, within: ReportPeriod = period) =>
      owner === null
        ? null
        : link("/billing/tax-invoices", { issued: range(within), currency, owner }),
    stillToPay: (currency: string) =>
      owner === null
        ? null
        : link("/billing", { status: "UNPAID,PARTIAL", currency, owner }),
    late: (currency: string) =>
      owner === null ? null : link("/billing", { due: "OVERDUE", currency, owner }),
    /** Not due yet opens the two not-late values of the Due filter, still unpaid. */
    bucket: (bucket: AgeingBucket, currency: string) =>
      owner === null
        ? null
        : bucket === "NOT_DUE"
          ? link("/billing", {
              due: "NEXT_30_DAYS,LATER",
              status: "UNPAID,PARTIAL",
              currency,
              owner,
            })
          : link("/billing", { due: bucket, currency, owner }),
    owing: (clientId: string, currency: string) =>
      owner === null
        ? null
        : link("/billing", {
            company: clientId,
            status: "UNPAID,PARTIAL",
            currency,
            owner,
          }),
    topClient: (accountId: string, currency: string) =>
      owner === null
        ? null
        : link("/billing/payments", {
            company: accountId,
            paid: range(period),
            currency,
            owner,
          }),
    /** A staff row names its person, so it opens even when the report's own ids are many. */
    topStaff: (ownerId: string, currency: string) =>
      link("/billing/payments", { owner: ownerId, paid: range(period), currency }),
  };
}

/** Service work links. `serviceIds` are the page's own service filter, added to every link. */
export function serviceLinks(
  period: ReportPeriod,
  links: ReportLinks,
  serviceIds: string[] = [],
) {
  const open = (
    query: { outcome?: ServiceOutcome; service?: string; person?: string },
  ) => {
    const who = query.person ?? reportOwner(links);
    if (who === null) return null;
    return link("/services", {
      layout: "list",
      "due-between": range(period),
      // Without an outcome every outcome is named, which makes the list show all six statuses.
      outcome: (query.outcome ? [query.outcome] : SERVICE_OUTCOMES).join(","),
      service: query.service ?? joinIds(serviceIds),
      who,
    });
  };
  return { open };
}

// ---------------------------------------------------------------------------------------------
// Stat cards. Built from what the server sent; counts only are worked out here, never money.
// ---------------------------------------------------------------------------------------------

/** "AED 1,200/m" for a deal value line; one-time work has no suffix. */
function dealValueText(line: { currency: string; billingInterval: keyof typeof PERIOD_SUFFIX; value: string }) {
  return `${formatMoney(line.value, line.currency)}${PERIOD_SUFFIX[line.billingInterval] ?? ""}`;
}

export function salesStatCards(
  report: SalesReport,
  period: ReportPeriod,
  sourceIds: string[] = [],
): StatCardSpec[] {
  const cards: StatCardSpec[] = [];
  const { leads, closedDeals } = report;
  if (leads) {
    const l = salesLinks(period, leads.links, sourceIds);
    const f = leads.funnel;
    cards.push({
      key: "leads-received",
      label: "Leads received",
      icon: UserAdd01Icon,
      accent: "cyan",
      href: l.funnelStep("added"),
      figure: { kind: "count", value: f.added, late: false },
      detail: { text: `${leads.alsoCounted.stillNew} still new` },
    });
    cards.push({
      key: "leads-converted",
      label: "Converted",
      icon: UserCheck01Icon,
      accent: "violet",
      href: l.funnelStep("converted"),
      figure: { kind: "count", value: f.converted, late: false },
      detail: {
        text:
          f.added > 0
            ? `${Math.round((f.converted / f.added) * 100)}% of received`
            : "Nothing received yet",
      },
    });
  }
  if (closedDeals) {
    const d = closedDealsLinks(period, closedDeals.links, {
      won: closedDeals.wonStageId,
      lost: closedDeals.lostStageId,
    });
    const lines = closedDeals.won.byCurrency;
    const first = companyCurrencyFirst(lines, report.companyCurrency)[0];
    const detail: StatDetailLine = first
      ? {
          text: `${dealValueText(first)}${lines.length > 1 ? ` +${lines.length - 1} more` : ""}`,
        }
      : { text: closedDeals.won.deals > 0 ? "No amounts on these deals" : "No deals won" };
    cards.push({
      key: "deals-won",
      label: "Deals won",
      icon: Agreement01Icon,
      accent: "emerald",
      href: d.won(),
      figure: { kind: "count", value: closedDeals.won.deals, late: false },
      detail,
    });
    cards.push({
      key: "win-rate",
      label: "Win rate",
      icon: CheckmarkCircle02Icon,
      accent: "blue",
      href: d.wonAndLost(),
      figure:
        closedDeals.winRate === null
          ? { kind: "count", value: "–", late: false }
          : { kind: "count", value: closedDeals.winRate, late: false, suffix: "%" },
      detail: {
        text: `${closedDeals.won.deals} won · ${closedDeals.lost.deals} lost`,
      },
    });
  }
  return cards;
}

/** The currency the Money cards and chart show: the chosen one, else the company's, else the first. */
export function moneyCurrency(report: MoneyReport, chosen: string | null): string {
  if (chosen && report.currencies.includes(chosen)) return chosen;
  if (report.currencies.includes(report.companyCurrency)) return report.companyCurrency;
  return report.currencies[0] ?? report.companyCurrency;
}

export function moneyStatCards(
  report: MoneyReport,
  currency: string,
  period: ReportPeriod,
): StatCardSpec[] {
  const l = moneyLinks(period, report.links);
  const cell = report.totals.find((c) => c.currency === currency);
  const others = companyCurrencyFirst(
    report.totals.filter((c) => c.currency !== currency && hasAmount(c.received)),
    report.companyCurrency,
  );
  const receivedDetail: StatDetailLine = others[0]
    ? {
        text: `+ ${formatMoney(others[0].received, others[0].currency)}${others.length > 1 ? ` +${others.length - 1} more` : ""}`,
      }
    : { text: `${cell?.payments ?? 0} ${cell?.payments === 1 ? "payment" : "payments"}` };
  const owed = report.receivables.byCurrency.find((r) => r.currency === currency);
  const late = owed ? hasAmount(owed.late) : false;
  return [
    {
      key: "received",
      label: "Received",
      icon: MoneyReceive02Icon,
      accent: "emerald",
      href: l.received(currency),
      figure: {
        kind: "money",
        line: { key: currency, currency, amount: cell?.received ?? "0" },
        more: 0,
      },
      detail: receivedDetail,
    },
    {
      key: "invoiced",
      label: "Invoiced",
      icon: Invoice01Icon,
      accent: "blue",
      href: l.invoiced(currency),
      figure: {
        kind: "money",
        line: { key: currency, currency, amount: cell?.invoicedTotal ?? "0" },
        more: 0,
      },
      detail: {
        text: `net ${formatMoney(cell?.invoicedNet ?? "0", currency)} · VAT ${formatMoney(cell?.invoicedVat ?? "0", currency)}`,
      },
    },
    {
      key: "still-to-pay",
      label: "Still to pay",
      icon: Wallet01Icon,
      accent: "violet",
      href: l.stillToPay(currency),
      figure: {
        kind: "money",
        line: { key: currency, currency, amount: owed?.outstanding ?? "0" },
        more: 0,
      },
      detail: {
        text: `${owed?.periods ?? 0} open ${owed?.periods === 1 ? "bill" : "bills"}`,
      },
    },
    {
      key: "late",
      label: "Late",
      icon: Alert02Icon,
      accent: late ? "coral" : "emerald",
      href: l.late(currency),
      figure: {
        kind: "money",
        line: { key: currency, currency, amount: owed?.late ?? "0", late },
        more: 0,
      },
      detail: late
        ? {
            text: `late, ${owed?.latePeriods ?? 0} ${owed?.latePeriods === 1 ? "bill" : "bills"}`,
            mark: "late",
          }
        : { text: "Nothing late" },
    },
  ];
}

export function serviceStatCards(
  report: ServiceWorkReport,
  period: ReportPeriod,
  serviceIds: string[] = [],
): StatCardSpec[] {
  const l = serviceLinks(period, report.links, serviceIds);
  const t: ServiceOutcomeCounts = report.totals;
  const judged = t.onTime + t.doneLate + t.lateNow;
  return [
    {
      key: "work-due",
      label: "Work due",
      icon: Task01Icon,
      accent: "blue",
      href: l.open({}),
      figure: { kind: "count", value: t.due, late: false },
      detail: { text: `${t.open} still open` },
    },
    {
      key: "on-time",
      label: "On time",
      icon: CheckmarkCircle02Icon,
      accent: "emerald",
      href: l.open({ outcome: "ON_TIME" }),
      figure:
        t.onTimeRate === null
          ? { kind: "count", value: "–", late: false }
          : { kind: "count", value: t.onTimeRate, late: false, suffix: "%" },
      detail: {
        text:
          judged > 0 ? `${t.onTime} of ${judged} finished or late` : "Nothing finished or late",
      },
    },
    {
      key: "done-late",
      label: "Done late",
      icon: Clock01Icon,
      accent: "amber",
      href: l.open({ outcome: "DONE_LATE" }),
      figure: { kind: "count", value: t.doneLate, late: false },
      detail: { text: "Finished after the due date" },
    },
    {
      key: "late-now",
      label: "Late now",
      icon: Alert02Icon,
      accent: "coral",
      href: l.open({ outcome: "LATE_NOW" }),
      figure: { kind: "count", value: t.lateNow, late: t.lateNow > 0 },
      detail:
        t.lateNow > 0
          ? { text: "late, not finished", mark: "late" }
          : { text: "Nothing late" },
    },
  ];
}
