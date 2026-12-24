import {
  Agreement01Icon,
  Alert02Icon,
  Calendar03Icon,
  FileAttachmentIcon,
  Invoice01Icon,
  Invoice03Icon,
  Mail01Icon,
  MoneyReceive02Icon,
  Task01Icon,
  UserAccountIcon,
  UserAdd01Icon,
  Wallet01Icon,
} from "@hugeicons/core-free-icons";
import type { Accent } from "@/lib/chart-colors";
import { formatMoney } from "@/lib/money";
import type {
  Dashboard,
  DashboardFollowUpRow,
  DashboardFunnel,
  DashboardReach,
} from "@/types";

type HugeIcon = typeof Task01Icon;

/** Text colour for a late figure; readable in light and dark view. Icon and the word "late" go with it. */
export const LATE_TEXT_CLASS = "text-destructive";

/** Reach captions on the dashboard. */
export const REACH_LABEL: Record<DashboardReach, string> = {
  OWN: "Yours",
  TEAM: "Your team",
  COMPANY: "Whole company",
};

/**
 * Builds a list link from its URL keys. Values are the ones the list's own filters read (the
 * keys are the ones in the filter components: `status`, `owner`, `who`, `assignee`, `due`, `stage`,
 * `expiring`, `followup`, `added`, `paid`, `currency`, `work`, `cycle`). Empty values are left out.
 */
export function link(path: string, query: Record<string, string | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value) search.set(key, value);
  }
  const text = search.toString();
  return text ? `${path}?${text}` : path;
}

/** Open work statuses, as the Services list's Status filter spells them. */
const OPEN_WORK_STATUSES = "NOT_STARTED,WAITING_DOCUMENTS,IN_PROGRESS,IN_REVIEW";
/** "Due today or later": the not-late half of the Services list's Due filter. */
const NOT_LATE = "NEXT_30_DAYS,LATER";

export type RingState = "late" | "waiting" | "inProgress" | "notStarted";
export type FunnelStep = "added" | "contacted" | "qualified" | "converted";

/** Lead statuses (the Leads list's lowercase URL values) each funnel step counts. */
const FUNNEL_STATUSES: Record<FunnelStep, string | undefined> = {
  added: undefined,
  contacted: "contacted,qualified,unqualified,converted",
  qualified: "qualified,converted",
  converted: "converted",
};

const RECORD_PATH = {
  LEADS: "/leads",
  ACCOUNTS: "/companies",
  CONTACTS: "/contacts",
  DEALS: "/deals",
} as const;

/**
 * Each dashboard figure and row opens the list or record it counts, with the same filters. The
 * list is asked for (`layout=list`) where it also has a board, so the list's total is the figure.
 * `me` narrows to the reader's own records (My work only).
 */
export const dashboardLinks = {
  /** The follow-ups list's Due view (due today and late), as the figure counts them. */
  followUps: (me?: string) => link("/follow-ups", { assignee: me }),
  followUpRecord: (row: DashboardFollowUpRow, me: string) =>
    row.record
      ? `${RECORD_PATH[row.record.entity]}/${row.record.id}`
      : dashboardLinks.followUps(me),
  serviceLate: (me?: string) =>
    link("/services", { layout: "list", due: "OVERDUE", who: me }),
  serviceNext7Days: (me?: string) =>
    link("/services", { layout: "list", due: "NEXT_7_DAYS", who: me }),
  serviceRing: (state: RingState) => {
    switch (state) {
      case "late":
        return link("/services", { layout: "list", due: "OVERDUE" });
      case "waiting":
        return link("/services", {
          layout: "list",
          status: "WAITING_DOCUMENTS",
          due: NOT_LATE,
        });
      case "inProgress":
        return link("/services", {
          layout: "list",
          status: "IN_PROGRESS,IN_REVIEW",
          due: NOT_LATE,
        });
      case "notStarted":
        return link("/services", {
          layout: "list",
          status: "NOT_STARTED",
          due: NOT_LATE,
        });
    }
  },
  /** Open work that is due today or later (not late). */
  serviceOnTrack: () =>
    link("/services", {
      layout: "list",
      status: OPEN_WORK_STATUSES,
      due: NOT_LATE,
    }),
  /** Active clients and those waiting for their first payment. */
  clientsLive: () => link("/clients", { status: "ACTIVE,SETTING_UP" }),
  /** The reader's own open work (the Today group's "See all"). */
  serviceMine: (me: string) =>
    link("/services", { layout: "list", status: OPEN_WORK_STATUSES, who: me }),
  /** Every open piece of work waiting on the client's documents, late or not. */
  waitingDocuments: () =>
    link("/services", { layout: "list", status: "WAITING_DOCUMENTS" }),
  workSheet: (id: string, me: string) =>
    link("/services", { layout: "list", who: me, work: id }),
  quotationsExpiring: (me?: string) =>
    link("/quotations", { expiring: "7", owner: me }),
  proformaDrafts: () => link("/proformas", { status: "DRAFT" }),
  deals: (stageIds: string[], me?: string) =>
    link("/deals", { layout: "list", stage: stageIds.join(","), owner: me }),
  /** Deals created in a date range (any stage; archived are left out by the list's default). */
  dealsCreated: (from: string, to: string) =>
    link("/deals", { layout: "list", created: `${from}..${to}` }),
  leadsNotContacted: (me?: string) =>
    link("/leads", { layout: "list", status: "new", owner: me }),
  /** Lead follow-ups late or due today. */
  leadsFollowUp: (me?: string) =>
    link("/leads", { layout: "list", followup: "overdue,today", owner: me }),
  leadsAdded: (from: string, to: string) =>
    link("/leads", { layout: "list", added: `${from}..${to}` }),
  funnelStep: (step: FunnelStep, from: string, to: string) =>
    link("/leads", {
      layout: "list",
      added: `${from}..${to}`,
      status: FUNNEL_STATUSES[step],
    }),
  billingStillToPay: () => link("/billing", { status: "UNPAID,PARTIAL" }),
  billingLate: () => link("/billing", { due: "OVERDUE" }),
  billingNext30Days: () => link("/billing", { due: "NEXT_30_DAYS" }),
  billingCycle: (id: string) => link("/billing", { cycle: id }),
  billing: () => "/billing",
  /** The Payments received list for a date range and, optionally, one currency. */
  moneyReceived: (from: string, to: string, currency?: string) =>
    link("/billing/payments", { paid: `${from}..${to}`, currency }),
  /** Leads from one source in a date range. A null source (no source) has no filter: no link. */
  leadSource: (sourceId: string, from: string, to: string) =>
    link("/leads", { layout: "list", source: sourceId, added: `${from}..${to}` }),
  /**
   * Follow-ups due in a range, of one assignee (or everyone's when none): all due (`view=all`),
   * done (`view=done`), open (`due=open`) or late (`due=late`), each with `due-between`.
   */
  followUpsDue: (
    assigneeId: string | undefined,
    kind: "due" | "done" | "open" | "late",
    from: string,
    to: string,
  ) =>
    link("/follow-ups", {
      assignee: assigneeId,
      view: kind === "due" ? "all" : kind === "done" ? "done" : undefined,
      due: kind === "open" || kind === "late" ? kind : undefined,
      "due-between": `${from}..${to}`,
    }),
  paymentsOfCompany: (accountId: string, from: string, to: string, currency: string) =>
    link("/billing/payments", { company: accountId, paid: `${from}..${to}`, currency }),
  /** Payments of one deal owner in a range and currency. */
  paymentsOfOwner: (ownerId: string, from: string, to: string, currency: string) =>
    link("/billing/payments", { owner: ownerId, paid: `${from}..${to}`, currency }),
  clients: (status: "ACTIVE" | "SETTING_UP") => link("/clients", { status }),
};

/** True when a decimal string is not zero (text check; money is never turned into a number). */
export function hasAmount(amount: string): boolean {
  return /[1-9]/.test(amount);
}

/** "Good morning" before 12, "Good afternoon" before 17, otherwise "Good evening". */
export function greetingFor(hour: number): string {
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

/** Rows with the company currency first, then A to Z (a stable order; amounts are untouched). */
export function companyCurrencyFirst<T extends { currency: string }>(
  rows: T[],
  companyCurrency: string,
): T[] {
  const rank = (code: string) => (code === companyCurrency ? 0 : 1);
  return [...rows].sort(
    (a, b) =>
      rank(a.currency) - rank(b.currency) ||
      a.currency.localeCompare(b.currency),
  );
}

export type StatDetailLine = {
  text: string;
  /**
   * "late" is red with the alert icon. "up" and "down" make the line a comparison pill with an
   * arrow (never coloured good or bad). All come with words.
   */
  mark?: "late" | "up" | "down";
};

export type StatMoneyLine = {
  key: string;
  currency: string;
  amount: string;
  late?: boolean;
};

export type StatCardSpec = {
  key: string;
  label: string;
  icon: HugeIcon;
  /** This card's own colour (icon chip and bar). Late overrides it with red. */
  accent: Accent;
  /** Null when the figure may not open a list (a report whose reach is narrower than the lists). */
  href: string | null;
  /** Either a count, or one line per currency exactly as the server sent them. */
  figure:
    | {
        kind: "count";
        /** A text such as "–" stands in for a rate that cannot be worked out. */
        value: number | string;
        late: boolean;
        /** Written right after the value, for example "%". */
        suffix?: string;
      }
    | {
        kind: "money";
        /** One line only (the company currency first); the rest are counted in `more`. */
        line: StatMoneyLine;
        /** How many other currencies the list behind the card also holds. */
        more: number;
      };
  /** One short line under the figure (a comparison pill, a caption or a late note). */
  detail: StatDetailLine;
  /** When the caption is a list of its own (Open deals: deals created this month). */
  detailHref?: string;
};

/** "12% up on last month to date", or why there is no percentage. */
function changeLine(percent: number | null): StatDetailLine {
  if (percent === null) {
    return { text: "No payments in the same days last month" };
  }
  if (percent === 0) return { text: "Same as last month to date" };
  return percent > 0
    ? { text: `${percent}% up on last month to date`, mark: "up" }
    : { text: `${Math.abs(percent)}% down on last month to date`, mark: "down" };
}

/** "5 more than last month to date" for counts. */
function countChangeLine(now: number, before: number): StatDetailLine {
  const diff = now - before;
  if (diff === 0) return { text: "Same as last month to date" };
  return diff > 0
    ? { text: `${diff} more than last month to date`, mark: "up" }
    : { text: `${Math.abs(diff)} fewer than last month to date`, mark: "down" };
}

function moneyReceivedCard(data: Dashboard): StatCardSpec | null {
  const m = data.overview.moneyReceived;
  if (!m) return null;
  const rows = companyCurrencyFirst(m.byCurrency, data.companyCurrency);
  const main = rows[0];
  const currency = main?.currency ?? data.companyCurrency;
  const others = rows.length > 1 ? rows.length - 1 : 0;
  return {
    key: "money-received",
    label: "Money received this month",
    icon: MoneyReceive02Icon,
    accent: "emerald",
    href: dashboardLinks.moneyReceived(data.monthStart, data.today, currency),
    figure: {
      kind: "money",
      line: { key: currency, currency, amount: main ? main.thisMonth : "0" },
      more: others,
    },
    detail: main ? changeLine(main.changePercent) : changeLine(null),
  };
}

function stillToPayCard(data: Dashboard): StatCardSpec | null {
  const r = data.overview.receivables;
  if (!r) return null;
  const rows = companyCurrencyFirst(r.byCurrency, data.companyCurrency);
  const owing = rows.filter((row) => hasAmount(row.outstanding));
  const late = rows.filter((row) => hasAmount(row.overdue));
  const lateLine: StatDetailLine =
    late.length > 0
      ? {
          text: `${formatMoney(late[0].overdue, late[0].currency)} late${late.length > 1 ? ` +${late.length - 1} more` : ""}`,
          mark: "late",
        }
      : { text: "Nothing late" };
  return {
    key: "still-to-pay",
    label: "Still to pay",
    icon: Invoice03Icon,
    accent: "violet",
    href: dashboardLinks.billingStillToPay(),
    figure: {
      kind: "money",
      line: owing[0]
        ? { key: owing[0].currency, currency: owing[0].currency, amount: owing[0].outstanding }
        : { key: "none", currency: data.companyCurrency, amount: "0" },
      more: Math.max(0, owing.length - 1),
    },
    detail: lateLine,
  };
}

function openDealsCard(data: Dashboard): StatCardSpec | null {
  const p = data.overview.pipeline;
  if (!p || p.openStageIds.length === 0) return null;
  const detail: StatDetailLine = {
    text: `${p.createdThisMonth} new this month · ${p.createdLastMonthToDate} last month to date`,
    mark:
      p.createdThisMonth > p.createdLastMonthToDate
        ? "up"
        : p.createdThisMonth < p.createdLastMonthToDate
          ? "down"
          : undefined,
  };
  return {
    key: "open-deals",
    label: "Open deals",
    icon: Agreement01Icon,
    accent: "blue",
    href: dashboardLinks.deals(p.openStageIds),
    figure: { kind: "count", value: p.openDeals, late: false },
    detail,
    detailHref: dashboardLinks.dealsCreated(data.monthStart, data.today),
  };
}

function leadsAddedCard(data: Dashboard): StatCardSpec | null {
  const l = data.overview.leads;
  if (!l) return null;
  return {
    key: "leads-added",
    label: "Leads added this month",
    icon: UserAdd01Icon,
    accent: "cyan",
    href: dashboardLinks.leadsAdded(data.monthStart, data.today),
    figure: { kind: "count", value: l.addedThisMonth, late: false },
    detail: countChangeLine(l.addedThisMonth, l.addedLastMonthToDate),
  };
}

function serviceLateCard(data: Dashboard): StatCardSpec | null {
  const s = data.overview.serviceWork;
  if (!s) return null;
  return {
    key: "service-late-company",
    label: "Service work late",
    icon: Task01Icon,
    accent: "coral",
    href: dashboardLinks.serviceLate(),
    figure: { kind: "count", value: s.late, late: s.late > 0 },
    detail: { text: `${s.dueNext7Days} due in 7 days` },
  };
}

function myFollowUpsCard(data: Dashboard): StatCardSpec | null {
  const f = data.myWork.followUps;
  if (!f) return null;
  const due = f.dueToday + f.late;
  return {
    key: "my-follow-ups",
    label: "Your follow-ups due",
    icon: Calendar03Icon,
    accent: "blue",
    href: dashboardLinks.followUps(data.me.id),
    figure: { kind: "count", value: due, late: false },
    detail:
      f.late > 0
        ? { text: `${f.late} late`, mark: "late" }
        : { text: "None late" },
  };
}

function myLeadsCard(data: Dashboard): StatCardSpec | null {
  const l = data.myWork.leads;
  if (!l) return null;
  const leads = data.overview.leads;
  // The reader's own card must not mix in a wider count without saying how wide it is.
  const addedText = leads
    ? leads.reach === "OWN"
      ? `${leads.addedThisMonth} added this month`
      : `${leads.addedThisMonth} added this month by ${leads.reach === "TEAM" ? "your team" : "the whole company"}`
    : "Not contacted yet";
  return {
    key: "my-leads",
    label: "New leads to contact",
    icon: UserAdd01Icon,
    accent: "cyan",
    href: dashboardLinks.leadsNotContacted(data.me.id),
    figure: { kind: "count", value: l.notContacted, late: false },
    detail: { text: addedText },
  };
}

function myDealsCard(data: Dashboard): StatCardSpec | null {
  const d = data.myWork.deals;
  if (!d || d.openStageIds.length === 0) return null;
  return {
    key: "my-deals",
    label: "Your open deals",
    icon: Agreement01Icon,
    accent: "violet",
    href: dashboardLinks.deals(d.openStageIds, data.me.id),
    figure: { kind: "count", value: d.open, late: false },
    detail: { text: `${d.awaitingPayment} waiting for payment` },
  };
}

function myServiceLateCard(data: Dashboard): StatCardSpec | null {
  const s = data.myWork.serviceWork;
  if (!s) return null;
  return {
    key: "my-service-late",
    label: "Your service work late",
    icon: Task01Icon,
    accent: "coral",
    href: dashboardLinks.serviceLate(data.me.id),
    figure: { kind: "count", value: s.late, late: s.late > 0 },
    detail: { text: `${s.dueNext7Days} due in 7 days` },
  };
}

function waitingDocumentsCard(data: Dashboard): StatCardSpec | null {
  const s = data.overview.serviceWork;
  if (!s) return null;
  return {
    key: "waiting-documents",
    label: "Waiting for client documents",
    icon: FileAttachmentIcon,
    accent: "amber",
    href: dashboardLinks.waitingDocuments(),
    figure: { kind: "count", value: s.waitingDocumentsAll, late: false },
    detail: { text: "Asked, not yet received" },
  };
}

function myServiceSoonCard(data: Dashboard): StatCardSpec | null {
  const s = data.myWork.serviceWork;
  if (!s) return null;
  return {
    key: "my-service-soon",
    label: "Service work due in 7 days",
    icon: Task01Icon,
    accent: "emerald",
    href: dashboardLinks.serviceNext7Days(data.me.id),
    figure: { kind: "count", value: s.dueNext7Days, late: false },
    detail: { text: "Starting with the earliest due date" },
  };
}

/**
 * The four stat cards at the top, chosen from what the reader may see and how far it reaches (never
 * from the role's name). A reader who sees their team's or the whole company's money runs the
 * business and gets the business row; everyone else gets their own row. Cards the reader may not
 * see are not built at all. With fewer than four available, the row shows what there is.
 */
export function statCardsFor(data: Dashboard): StatCardSpec[] {
  const money = data.overview.moneyReceived;
  const business = money !== null && money.reach !== "OWN";
  const builders = business
    ? [
        moneyReceivedCard,
        stillToPayCard,
        openDealsCard,
        leadsAddedCard,
        serviceLateCard,
      ]
    : [
        myFollowUpsCard,
        myLeadsCard,
        myDealsCard,
        myServiceLateCard,
        waitingDocumentsCard,
        myServiceSoonCard,
        moneyReceivedCard,
      ];
  const cards: StatCardSpec[] = [];
  for (const build of builders) {
    const card = build(data);
    if (card) cards.push(card);
    if (cards.length === 4) break;
  }
  return cards;
}

export type AttentionItemSpec = {
  key: string;
  label: string;
  count: number;
  href: string;
  icon: HugeIcon;
  /**
   * What kind of item it is: `late` (coral, only service work and bills), `waiting` (amber: waiting
   * on someone or due soon) or `info` (blue). The label says it in words too.
   */
  tone: "late" | "waiting" | "info";
  /** A short second line, for example the late amount. */
  detail?: string;
};

/**
 * Everything that needs a person, in the order of the plan: late things first, then things waiting
 * on someone. An item is built only when its section is not null, and shown only above zero.
 */
export function attentionItemsFor(data: Dashboard): AttentionItemSpec[] {
  const { overview, myWork, me } = data;
  const items: AttentionItemSpec[] = [];
  const add = (item: AttentionItemSpec | null) => {
    if (item && item.count > 0) items.push(item);
  };

  const sw = overview.serviceWork;
  add(
    sw && {
      key: "service-late",
      label: "Service work late",
      count: sw.late,
      href: dashboardLinks.serviceLate(),
      icon: Alert02Icon,
      tone: "late",
    },
  );

  const r = overview.receivables;
  if (r) {
    const rows = companyCurrencyFirst(r.byCurrency, data.companyCurrency);
    const count = rows.reduce((sum, row) => sum + row.latePeriods, 0);
    const first = rows.find((row) => hasAmount(row.overdue));
    const more = rows.filter((row) => hasAmount(row.overdue)).length - 1;
    add({
      key: "bills-late",
      label: "Bills late",
      count,
      href: dashboardLinks.billingLate(),
      icon: Alert02Icon,
      tone: "late",
      detail: first
        ? `${formatMoney(first.overdue, first.currency)} late${more > 0 ? ` +${more} more` : ""}`
        : undefined,
    });
  }

  const f = overview.followUps;
  add(
    f && {
      key: "follow-ups",
      label: "Follow-ups due today or late",
      count: f.dueToday + f.late,
      href: dashboardLinks.followUps(f.reach === "OWN" ? me.id : undefined),
      icon: Calendar03Icon,
      tone: "waiting",
    },
  );

  const l = myWork.leads;
  add(
    l && {
      key: "lead-follow-ups",
      label: "Lead follow-ups due",
      count: l.followUpLate + l.followUpToday,
      href: dashboardLinks.leadsFollowUp(me.id),
      icon: Calendar03Icon,
      tone: "waiting",
    },
  );

  const q = overview.quotations;
  add(
    q && {
      key: "quotations-expiring",
      label: "Quotations expiring in 7 days",
      count: q.expiringNext7Days,
      href: dashboardLinks.quotationsExpiring(),
      icon: Invoice03Icon,
      tone: "waiting",
    },
  );

  add(
    sw && {
      key: "waiting-documents",
      label: "Waiting for client documents",
      count: sw.waitingDocumentsAll,
      href: dashboardLinks.waitingDocuments(),
      icon: FileAttachmentIcon,
      tone: "waiting",
    },
  );

  const p = overview.pipeline;
  const awaiting = p?.byStage.find((s) => s.stage.awaitingPayment);
  add(
    p && awaiting
      ? {
          key: "deals-awaiting",
          label: "Deals waiting for payment",
          count: awaiting.deals,
          href: dashboardLinks.deals([awaiting.stage.id]),
          icon: Agreement01Icon,
          tone: "waiting",
        }
      : null,
  );

  const c = overview.clients;
  add(
    c && {
      key: "clients-setting-up",
      label: "Clients waiting for their first payment",
      count: c.settingUp,
      href: dashboardLinks.clients("SETTING_UP"),
      icon: UserAccountIcon,
      tone: "info",
    },
  );

  const w = overview.waitingPayments;
  add(
    w && {
      key: "waiting-payments",
      label: "Payments not on a bill yet",
      count: w.count,
      href: dashboardLinks.billing(),
      icon: Wallet01Icon,
      tone: "waiting",
    },
  );

  const pf = overview.proformas;
  add(
    pf && {
      key: "proformas-drafts",
      label: "Proformas not sent",
      count: pf.drafts,
      href: dashboardLinks.proformaDrafts(),
      icon: Invoice01Icon,
      tone: "waiting",
    },
  );

  const ln = overview.leads;
  add(
    ln && {
      key: "leads-new",
      label: "New leads not contacted",
      count: ln.notContacted,
      href: dashboardLinks.leadsNotContacted(),
      icon: Mail01Icon,
      tone: "info",
    },
  );
  return items;
}

/** The funnel steps in order, with the word and the count for each. */
export function funnelSteps(
  funnel: DashboardFunnel["funnel"],
): { key: FunnelStep | "won"; label: string; count: number | null }[] {
  return [
    { key: "added", label: "Added", count: funnel.added },
    { key: "contacted", label: "Contacted", count: funnel.contacted },
    { key: "qualified", label: "Qualified", count: funnel.qualified },
    { key: "converted", label: "Converted", count: funnel.converted },
    { key: "won", label: "Won", count: funnel.won },
  ];
}

/** A whole percent of `part` out of `whole`, for a bar label. Counts only; never money. */
export function percentOf(part: number, whole: number): number {
  return whole > 0 ? Math.round((part / whole) * 100) : 0;
}


export type RingSpec = {
  key: string;
  label: string;
  accent: Accent;
  /** Whole percent, made from counts only (never from money). */
  pct: number;
  /** The counts in words: "30 of 40 open work not late". */
  caption: string;
  /** Opens the list that holds the whole (the figure after "of"). */
  href: string;
};

/**
 * The progress rings, each a share made from counts already in the dashboard: work not late out
 * of open work, follow-ups not late out of those due, open bills not late out of open bills, and
 * active clients out of active plus waiting for their first payment. A ring whose section is null
 * or whose whole is zero is left out.
 */
export function ringsFor(data: Dashboard): RingSpec[] {
  const { overview } = data;
  const rings: RingSpec[] = [];
  const s = overview.serviceWork;
  if (s && s.open > 0) {
    const onTime = s.open - s.late;
    rings.push({
      key: "service-work",
      label: "Service work on time",
      accent: "blue",
      pct: percentOf(onTime, s.open),
      caption: `${onTime} of ${s.open} open work not late`,
      href: dashboardLinks.serviceOnTrack(),
    });
  }
  const f = overview.followUps;
  if (f && f.dueToday + f.late > 0) {
    const due = f.dueToday + f.late;
    rings.push({
      key: "follow-ups",
      label: "Follow-ups on time",
      accent: "violet",
      pct: percentOf(f.dueToday, due),
      caption: `${f.dueToday} of ${due} due follow-ups not late`,
      href: dashboardLinks.followUps(f.reach === "OWN" ? data.me.id : undefined),
    });
  }
  const r = overview.receivables;
  if (r) {
    const open = r.byCurrency.reduce((sum, row) => sum + row.periods, 0);
    const late = r.byCurrency.reduce((sum, row) => sum + row.latePeriods, 0);
    if (open > 0) {
      rings.push({
        key: "bills",
        label: "Bills on time",
        accent: "emerald",
        pct: percentOf(open - late, open),
        caption: `${open - late} of ${open} open bills not late`,
        href: dashboardLinks.billingStillToPay(),
      });
    }
  }
  const c = overview.clients;
  if (c && c.active + c.settingUp > 0) {
    const all = c.active + c.settingUp;
    rings.push({
      key: "clients",
      label: "Clients active",
      accent: "cyan",
      pct: percentOf(c.active, all),
      caption: `${c.active} of ${all} clients have paid`,
      href: dashboardLinks.clientsLive(),
    });
  }
  return rings;
}

/**
 * The lead filter value each "Leads by staff" column opens (the Leads list's own spelling of the
 * status, comma-separated). One map, easy to correct. Received has no status filter.
 */
export const STAFF_COLUMN_STATUS = {
  received: undefined,
  atc: "atc",
  contacted: "contacted",
  qualified: "qualified",
  converted: "converted",
  closed: "unqualified,junk",
} as const;
export type StaffColumn = keyof typeof STAFF_COLUMN_STATUS;

/** A count in the Leads by staff table opens the leads those staff received, in that status. */
export function staffLeadsLink(
  column: StaffColumn,
  from: string,
  to: string,
  ownerId?: string,
): string {
  return link("/leads", {
    layout: "list",
    owner: ownerId,
    added: `${from}..${to}`,
    status: STAFF_COLUMN_STATUS[column],
  });
}
