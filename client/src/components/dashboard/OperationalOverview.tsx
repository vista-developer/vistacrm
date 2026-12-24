"use client";

import { useState } from "react";
import Link from "next/link";
import { Ring } from "@/components/charts/ring";
import { RingChart } from "@/components/charts/ring-chart";
import { MiniBar } from "@/components/dashboard/MiniBar";
import { ContentSurface } from "@/components/layout/ContentSurface";
import { usePrefersReducedMotion } from "@/hooks/usePrefersReducedMotion";
import { ACCENT_DOT, ACCENT_VAR, BKLIT_VARS } from "@/lib/chart-colors";
import { ringsFor } from "@/lib/dashboard";
import { cn } from "@/lib/utils";
import type { Dashboard } from "@/types";

const INSTANT = { duration: 0 } as const;

/**
 * "Operational overview": animated concentric rings (the Bklit ring chart) with the average in the
 * middle, and beside them one row per ring: a dot, its name, its percent, a thin bar and the
 * counts in words. Every percent comes from counts already on the dashboard. The rows are the text
 * version of the chart and each opens the list that holds the whole. A ring whose section the
 * reader may not see is not drawn, and the card needs at least two rings. Hovering a row or a ring
 * highlights both. With reduced motion the rings do not animate.
 */
export function OperationalOverview({ data }: { data: Dashboard }) {
  const reduceMotion = usePrefersReducedMotion();
  const [hovered, setHovered] = useState<number | null>(null);
  const rings = ringsFor(data);
  if (rings.length < 2) return null;

  const average = Math.round(
    rings.reduce((sum, ring) => sum + ring.pct, 0) / rings.length,
  );
  const active = hovered === null ? null : rings[hovered];
  const ringData = rings.map((ring) => ({
    label: ring.label,
    value: ring.pct,
    maxValue: 100,
    color: ACCENT_VAR[ring.accent],
  }));

  return (
    <ContentSurface aria-labelledby="dashboard-overview" className="@container flex flex-col gap-4">
      <div>
        <h2 id="dashboard-overview" className="text-base font-semibold">
          Operational overview
        </h2>
        <p className="text-sm text-muted-foreground">
          How much of what is open is on time.
        </p>
      </div>
      <div className="grid items-center gap-5 @md:grid-cols-[15rem_minmax(0,1fr)]">
        <div className="relative mx-auto size-60 max-w-full">
          <RingChart
            baseInnerRadius={54}
            className={cn("size-full", BKLIT_VARS)}
            data={ringData}
            hoveredIndex={hovered}
            onHoverChange={setHovered}
            ringGap={7}
            strokeWidth={12}
            enterTransition={reduceMotion ? INSTANT : undefined}
          >
            {rings.map((ring, index) => (
              <Ring
                key={ring.key}
                index={index}
                color={ACCENT_VAR[ring.accent]}
                animate={!reduceMotion}
              />
            ))}
          </RingChart>
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center"
          >
            <strong className="text-2xl font-semibold tracking-tight tabular-nums">
              {active ? active.pct : average}%
            </strong>
            <span className="mt-0.5 max-w-20 text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">
              {active ? active.label : "Overall"}
            </span>
          </div>
        </div>
        <ul className="flex min-w-0 flex-col gap-1">
          {rings.map((ring, index) => (
            <li
              key={ring.key}
              className={cn(
                "transition-opacity",
                hovered !== null && hovered !== index && "opacity-40",
              )}
              onMouseEnter={() => setHovered(index)}
              onMouseLeave={() => setHovered(null)}
            >
              <Link
                href={ring.href}
                className="flex min-h-11 flex-col gap-1.5 rounded-xl px-3 py-2 outline-none transition-colors hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                <span className="flex items-center gap-2.5">
                  <span
                    aria-hidden
                    className={cn("size-2.5 shrink-0 rounded-full", ACCENT_DOT[ring.accent])}
                  />
                  <span className="min-w-0 flex-1 text-sm font-medium">{ring.label}</span>
                  <span className="text-sm font-semibold tabular-nums">{ring.pct}%</span>
                </span>
                <MiniBar total={100} parts={[{ value: ring.pct, accent: ring.accent }]} />
                <span className="text-xs text-muted-foreground tabular-nums">
                  {ring.caption}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </ContentSurface>
  );
}
