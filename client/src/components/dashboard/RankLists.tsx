"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  ArrowDownRight01Icon,
  ArrowUpRight01Icon,
} from "@hugeicons/core-free-icons";
import { OptionSelect } from "@/components/common/OptionSelect";
import { MiniBar } from "@/components/dashboard/MiniBar";
import { FUNNEL_ACCENTS } from "@/lib/chart-colors";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";

const rowClass = cn(
  "flex min-h-10 items-center gap-2 rounded-lg px-2 py-1.5 text-sm outline-none transition-colors max-md:min-h-11",
  "hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50",
);
/** The same row without the hover look, for a row that does not open anything. */
const plainRowClass =
  "flex min-h-10 items-center gap-2 rounded-lg px-2 py-1.5 text-sm max-md:min-h-11";

function Rank({ n }: { n: number }) {
  return <span className="w-6 shrink-0 text-muted-foreground tabular-nums">{n}.</span>;
}

/** A row that opens a list when it has a link, and is plain text when it has none. */
function RankRow({ href, children }: { href: string | null; children: ReactNode }) {
  return href ? (
    <Link href={href} className={rowClass}>
      {children}
    </Link>
  ) : (
    <div className={plainRowClass}>{children}</div>
  );
}

export function CurrencyPicker({
  id,
  currencies,
  value,
  onChange,
}: {
  id: string;
  currencies: string[];
  value: string;
  onChange: (value: string) => void;
}) {
  if (currencies.length < 2) return null;
  return (
    <div className="flex items-center gap-2">
      <label htmlFor={id} className="text-sm text-muted-foreground">
        Currency
      </label>
      <OptionSelect
        id={id}
        className="w-24 max-md:h-11"
        value={value}
        options={currencies.map((code) => ({ value: code, label: code }))}
        onChange={onChange}
      />
    </div>
  );
}

export function pickCurrency(
  picked: string | null,
  currencies: string[],
  companyCurrency?: string,
): string {
  if (picked && currencies.includes(picked)) return picked;
  if (companyCurrency && currencies.includes(companyCurrency)) return companyCurrency;
  return currencies[0] ?? "";
}

export type SourceRow = {
  source: { id: string; name: string } | null;
  count: number;
  /** A short second line in words, such as "4 converted, 1 won". */
  detail?: string;
};

/**
 * Lead sources ranked by count, each with a thin bar sized by the top count. A source opens the
 * list `hrefFor` names for it; a null source (no source) is never a link, the leads list cannot
 * filter it. Rows only: the caller wraps them in a `RankCard` list.
 */
export function SourceRows({
  rows,
  others = 0,
  hrefFor,
}: {
  rows: SourceRow[];
  others?: number;
  hrefFor: (sourceId: string) => string | null;
}) {
  const top = rows[0]?.count ?? 0;
  return (
    <>
      {rows.map((row, index) => (
        <li key={row.source?.id ?? "none"}>
          <RankRow href={row.source ? hrefFor(row.source.id) : null}>
            <Rank n={index + 1} />
            <span className="flex min-w-0 flex-1 flex-col gap-1">
              <span className="flex items-baseline gap-2">
                <span className="truncate font-medium">{row.source?.name ?? "No source"}</span>
                {row.detail ? (
                  <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                    {row.detail}
                  </span>
                ) : null}
              </span>
              <MiniBar
                total={top}
                parts={[
                  {
                    value: row.count,
                    accent: FUNNEL_ACCENTS[index % FUNNEL_ACCENTS.length],
                  },
                ]}
              />
            </span>
            <span className="shrink-0 font-semibold tabular-nums">{row.count}</span>
          </RankRow>
        </li>
      ))}
      {others > 0 ? (
        <li className="px-2 py-1.5 text-xs text-muted-foreground">
          <span className="ms-8 tabular-nums">{others} more from other sources</span>
        </li>
      ) : null}
    </>
  );
}

/** Top clients by money received in one currency, each row a link to those payments. */
export function TopClientsList({
  rows,
  currency,
  hrefFor,
}: {
  rows: { account: { id: string; name: string }; amount: string; payments: number }[];
  currency: string;
  hrefFor: (accountId: string) => string | null;
}) {
  return (
    <>
      {rows.map((row, index) => (
        <li key={row.account.id}>
          <RankRow href={hrefFor(row.account.id)}>
            <Rank n={index + 1} />
            <span className="min-w-0 flex-1 truncate font-medium">{row.account.name}</span>
            <span className="shrink-0 font-semibold tabular-nums">
              {formatMoney(row.amount, currency)}
            </span>
          </RankRow>
        </li>
      ))}
    </>
  );
}

/**
 * Top staff by money received on their deals in one currency, each with a words-and-arrow
 * comparison (`phrase` says it in words for the percent, null when nothing was received before).
 */
export function TopStaffList({
  rows,
  currency,
  phrase,
  hrefFor,
}: {
  rows: {
    owner: { id: string; name: string; active: boolean };
    amount: string;
    changePercent: number | null;
  }[];
  currency: string;
  phrase: (percent: number | null) => string;
  hrefFor: (ownerId: string) => string | null;
}) {
  return (
    <>
      {rows.map((row, index) => {
        const pct = row.changePercent;
        return (
          <li key={row.owner.id}>
            <RankRow href={hrefFor(row.owner.id)}>
              <Rank n={index + 1} />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate font-medium">
                  {row.owner.name}
                  {row.owner.active ? null : (
                    <span className="font-normal text-muted-foreground"> (inactive)</span>
                  )}
                </span>
                <span className="flex items-center gap-1 text-xs text-muted-foreground">
                  {pct !== null && pct !== 0 ? (
                    <HugeiconsIcon
                      icon={pct > 0 ? ArrowUpRight01Icon : ArrowDownRight01Icon}
                      strokeWidth={2}
                      className="size-3.5 shrink-0"
                      aria-hidden
                    />
                  ) : null}
                  <span className="truncate">{phrase(pct)}</span>
                </span>
              </span>
              <span className="shrink-0 font-semibold tabular-nums">
                {formatMoney(row.amount, currency)}
              </span>
            </RankRow>
          </li>
        );
      })}
    </>
  );
}
