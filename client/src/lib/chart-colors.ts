import type { ChartConfig } from "@/components/ui/chart";

/**
 * The only place chart and accent colours are named. The six chart tokens in `globals.css` are
 * vibrant: `--chart-1` blue, `--chart-2` emerald, `--chart-3` amber, `--chart-4` coral red,
 * `--chart-5` violet, `--chart-6` cyan. Coral means "late" and amber means "waiting"; use them
 * for nothing else where the same page also shows lateness or waiting. Grey is not a chart
 * colour: a neutral series or a ring track uses the muted token (`var(--muted)`, `bg-muted`).
 * Recharts reads a series as `var(--color-<key>)` inside a `ChartContainer`. Meaning is always
 * said in words too (a legend, a tooltip and a table), never by colour alone. Class names are
 * written out in full here so Tailwind can find them.
 */
export type Accent = "blue" | "emerald" | "amber" | "coral" | "violet" | "cyan";

/** A tinted icon chip: the accent at 10% behind an icon in the accent. */
export const ACCENT_CHIP: Record<Accent, string> = {
  blue: "bg-chart-1/10 text-chart-1",
  emerald: "bg-chart-2/10 text-chart-2",
  amber: "bg-chart-3/15 text-chart-3",
  coral: "bg-chart-4/10 text-chart-4",
  violet: "bg-chart-5/10 text-chart-5",
  cyan: "bg-chart-6/10 text-chart-6",
};

/** A soft tint for a pill, with normal text on it. */
export const ACCENT_TINT: Record<Accent, string> = {
  blue: "bg-chart-1/10",
  emerald: "bg-chart-2/10",
  amber: "bg-chart-3/15",
  coral: "bg-chart-4/10",
  violet: "bg-chart-5/10",
  cyan: "bg-chart-6/10",
};

/** A solid dot. Decoration only; the words carry the meaning. */
export const ACCENT_DOT: Record<Accent, string> = {
  blue: "bg-chart-1",
  emerald: "bg-chart-2",
  amber: "bg-chart-3",
  coral: "bg-chart-4",
  violet: "bg-chart-5",
  cyan: "bg-chart-6",
};

/** An SVG fill, for shapes drawn by hand (funnel bands, thin progress bars). */
export const ACCENT_FILL: Record<Accent, string> = {
  blue: "fill-chart-1",
  emerald: "fill-chart-2",
  amber: "fill-chart-3",
  coral: "fill-chart-4",
  violet: "fill-chart-5",
  cyan: "fill-chart-6",
};

/** The token behind each accent, for recharts props that take a colour. */
export const ACCENT_VAR: Record<Accent, string> = {
  blue: "var(--chart-1)",
  emerald: "var(--chart-2)",
  amber: "var(--chart-3)",
  coral: "var(--chart-4)",
  violet: "var(--chart-5)",
  cyan: "var(--chart-6)",
};

/** The five funnel steps, one colour each: Added, Contacted, Qualified, Converted, Won. */
export const FUNNEL_ACCENTS: Accent[] = [
  "blue",
  "cyan",
  "violet",
  "amber",
  "emerald",
];

/**
 * Stage colours across the palette, in pipeline order; "Awaiting payment" is always amber so it
 * stays distinct. Coral is left out (it means late).
 */
const STAGE_ACCENTS: Accent[] = ["blue", "violet", "cyan", "emerald"];
export function stageAccent(index: number, awaitingPayment: boolean): Accent {
  return awaitingPayment ? "amber" : STAGE_ACCENTS[index % STAGE_ACCENTS.length];
}

export const MONEY_CHART_CONFIG = {
  received: { label: "Received", color: "var(--chart-2)" },
  invoiced: { label: "Invoiced", color: "var(--chart-1)" },
} satisfies ChartConfig;

export const DEAL_CHART_CONFIG = {
  deals: { label: "Open deals", color: "var(--chart-1)" },
} satisfies ChartConfig;

export const SERVICE_RING_CONFIG = {
  late: { label: "Late", color: "var(--chart-4)" },
  waiting: { label: "Waiting for documents", color: "var(--chart-3)" },
  inProgress: { label: "In progress", color: "var(--chart-1)" },
  notStarted: { label: "Not started", color: "var(--chart-6)" },
} satisfies ChartConfig;

/** Legend dots outside a chart, for the same four ring segments. */
export const SERVICE_RING_DOT: Record<keyof typeof SERVICE_RING_CONFIG, string> = {
  late: ACCENT_DOT.coral,
  waiting: ACCENT_DOT.amber,
  inProgress: ACCENT_DOT.blue,
  notStarted: ACCENT_DOT.cyan,
};

/** Small colour dots in the money tooltip, by series. */
export const MONEY_DOT = {
  received: ACCENT_DOT.emerald,
  invoiced: ACCENT_DOT.blue,
} as const;

/**
 * The CSS variables the vendored Bklit charts (`components/charts`) read, pointed at our theme
 * tokens. Put this on the chart's wrapper.
 */
export const BKLIT_VARS =
  "[--chart-background:var(--card)] [--chart-foreground:var(--foreground)] [--chart-foreground-muted:var(--muted-foreground)] [--chart-label:var(--muted-foreground)] [--chart-grid:var(--border)] [--chart-ring-background:var(--muted)]";

/** Receivables ageing: not yet due is emerald, every late bucket is coral (late). */
export const AGEING_CHART_CONFIG = {
  amount: { label: "Still to pay", color: "var(--chart-4)" },
} satisfies ChartConfig;

/** The bar colour of one ageing bucket: emerald for "not due yet", coral for every late one. */
export const AGEING_BUCKET_VAR = {
  NOT_DUE: "var(--chart-2)",
  LATE_1_30: "var(--chart-4)",
  LATE_31_60: "var(--chart-4)",
  LATE_61_90: "var(--chart-4)",
  LATE_OVER_90: "var(--chart-4)",
} as const;

/**
 * Service work outcomes, stacked: on time emerald, done late amber (itself a kind of lateness),
 * late now coral, still open blue, skipped the muted token.
 */
export const SERVICE_OUTCOME_CONFIG = {
  onTime: { label: "On time", color: "var(--chart-2)" },
  doneLate: { label: "Done late", color: "var(--chart-3)" },
  lateNow: { label: "Late now", color: "var(--chart-4)" },
  open: { label: "Still open", color: "var(--chart-1)" },
  skipped: { label: "Skipped", color: "color-mix(in oklab, var(--muted-foreground) 45%, transparent)" },
} satisfies ChartConfig;

/** Legend dots outside a chart, for the same outcomes. */
export const SERVICE_OUTCOME_DOT: Record<keyof typeof SERVICE_OUTCOME_CONFIG, string> = {
  onTime: ACCENT_DOT.emerald,
  doneLate: ACCENT_DOT.amber,
  lateNow: ACCENT_DOT.coral,
  open: ACCENT_DOT.blue,
  skipped: "bg-muted-foreground/45",
};
