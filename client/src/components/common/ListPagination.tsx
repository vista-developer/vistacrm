"use client";

import { useId } from "react";
import { Button } from "@/components/ui/button";
import { OptionSelect } from "@/components/common/OptionSelect";

export const PAGE_SIZE_OPTIONS = [10, 25, 50, 100] as const;
const SIZE_ITEMS = PAGE_SIZE_OPTIONS.map((n) => ({
  value: String(n),
  label: String(n),
}));

export function ListPagination({
  page,
  limit,
  total,
  isFetching,
  onPageChange,
  onLimitChange,
}: {
  page: number;
  limit: number;
  total: number;
  isFetching?: boolean;
  onPageChange: (page: number) => void;
  /** When passed, shows a "Rows per page" selector (10, 25, 50, 100). */
  onLimitChange?: (limit: number) => void;
}) {
  const sizeId = useId();
  const pageCount = Math.max(1, Math.ceil(total / limit));
  return (
    <nav
      aria-label="Pagination"
      className="flex flex-wrap items-center justify-between gap-3 text-sm"
    >
      <p className="text-muted-foreground tabular-nums">
        Page {page} of {pageCount} · {total}{" "}
        {total === 1 ? "result" : "results"}
      </p>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {onLimitChange ? (
          <div className="flex items-center gap-2">
            <label htmlFor={sizeId} className="text-muted-foreground">
              Rows per page
            </label>
            <OptionSelect
              id={sizeId}
              className="w-20"
              size="sm"
              value={String(limit)}
              options={SIZE_ITEMS}
              onChange={(next) => onLimitChange(Number(next))}
            />
          </div>
        ) : null}
        <div className="flex gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={page <= 1 || isFetching}
            onClick={() => onPageChange(page - 1)}
          >
            Previous
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={page >= pageCount || isFetching}
            onClick={() => onPageChange(page + 1)}
          >
            Next
          </Button>
        </div>
      </div>
    </nav>
  );
}
