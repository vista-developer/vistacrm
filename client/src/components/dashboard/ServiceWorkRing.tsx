"use client";

import Link from "next/link";
import { Group } from "@visx/group";
import { Pie } from "@visx/shape";
import { motion } from "motion/react";
import { MyNextWork } from "@/components/dashboard/MyRows";
import { ContentSurface } from "@/components/layout/ContentSurface";
import { usePrefersReducedMotion } from "@/hooks/usePrefersReducedMotion";
import { ACCENT_FILL, SERVICE_RING_DOT } from "@/lib/chart-colors";
import { dashboardLinks, percentOf, type RingState } from "@/lib/dashboard";
import { cn } from "@/lib/utils";
import type { Dashboard } from "@/types";

type ServiceWork = NonNullable<Dashboard["overview"]["serviceWork"]>;

const SEGMENTS: {
  key: RingState;
  label: string;
  field: keyof ServiceWork["states"];
  fill: string;
}[] = [
  { key: "late", label: "Late", field: "late", fill: ACCENT_FILL.coral },
  {
    key: "waiting",
    label: "Waiting for documents",
    field: "waitingDocuments",
    fill: ACCENT_FILL.amber,
  },
  {
    key: "inProgress",
    label: "In progress",
    field: "inProgress",
    fill: ACCENT_FILL.blue,
  },
  {
    key: "notStarted",
    label: "Not started",
    field: "notStarted",
    fill: ACCENT_FILL.cyan,
  },
];

const SIZE = 160;
const RADIUS = SIZE / 2;

/**
 * Open service work as a donut of four rounded parts (late, waiting for documents, in progress,
 * not started), drawn with visx arcs and faded in by Motion (not at all with reduced motion).
 * The picture is hidden from screen readers; the list beside it says the same in words, with each
 * count and share, and every row opens the Services list with that part's filters.
 */
export function ServiceWorkRing({
  serviceWork,
  data,
}: {
  serviceWork: ServiceWork;
  /** The whole dashboard, for the reader's own next work under the ring. */
  data: Dashboard;
}) {
  const reduceMotion = usePrefersReducedMotion();
  const { states, open } = serviceWork;
  const parts = SEGMENTS.map((s) => ({ ...s, value: states[s.field] })).filter(
    (s) => s.value > 0,
  );
  return (
    <ContentSurface
      aria-labelledby="dashboard-ring"
      className="@container flex flex-col gap-4"
    >
      <h2 id="dashboard-ring" className="text-base font-semibold">
        Service work
      </h2>
      {open === 0 ? (
        <p className="text-sm text-muted-foreground">No open service work.</p>
      ) : (
        <div className="flex flex-col items-center gap-4 @md:flex-row @md:items-center">
          <div className="relative size-40 shrink-0">
            <motion.svg
              aria-hidden
              viewBox={`0 0 ${SIZE} ${SIZE}`}
              className="size-40"
              initial={reduceMotion ? false : { opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.6, ease: "easeOut" }}
            >
              <Group top={RADIUS} left={RADIUS}>
                <Pie
                  data={parts}
                  pieValue={(d) => d.value}
                  pieSort={null}
                  outerRadius={RADIUS - 4}
                  innerRadius={RADIUS - 28}
                  cornerRadius={8}
                  padAngle={0.06}
                >
                  {({ arcs, path }) =>
                    arcs.map((arc) => (
                      <path
                        key={arc.data.key}
                        d={path(arc) ?? ""}
                        className={arc.data.fill}
                      />
                    ))
                  }
                </Pie>
              </Group>
            </motion.svg>
            <div
              aria-hidden
              className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center"
            >
              <span className="text-2xl font-semibold tabular-nums">
                {open}
              </span>
              <span className="text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">
                open
              </span>
            </div>
          </div>
          <ul className="flex w-full min-w-0 flex-1 flex-col">
            {SEGMENTS.map((s) => (
              <li key={s.key}>
                <Link
                  href={dashboardLinks.serviceRing(s.key)}
                  className="flex min-h-11 items-center gap-2.5 rounded-lg px-2 py-2 text-sm outline-none transition-colors hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  <span
                    aria-hidden
                    className={cn(
                      "size-2.5 shrink-0 rounded-full",
                      SERVICE_RING_DOT[s.key],
                    )}
                  />
                  <span className="min-w-0 flex-1">{s.label}</span>
                  <span className="font-medium tabular-nums">
                    {states[s.field]}
                  </span>
                  <span className="w-10 text-end text-xs text-muted-foreground tabular-nums">
                    {percentOf(states[s.field], open)}%
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
      <Link
        href={dashboardLinks.serviceNext7Days()}
        className="text-sm text-primary underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 max-md:py-3"
      >
        {serviceWork.dueNext7Days} due in 7 days
      </Link>
      <MyNextWork data={data} />
    </ContentSurface>
  );
}
