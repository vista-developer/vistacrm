"use client";

import type { ReactNode } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { RefreshIcon, Search01Icon } from "@hugeicons/core-free-icons";
import { Button } from "@/components/ui/button";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group";

/**
 * One-row list toolbar. Left, in order: optional search, refresh, then `children`
 * (Filters, Columns). Right (`actions`): the primary action. On small screens search and
 * refresh take the first row, and the buttons wrap onto the second.
 */
export function ListToolbar({
  search,
  refreshLabel,
  onRefresh,
  isRefreshing,
  children,
  actions,
}: {
  /** Omit to drop the list search (for example once a global search covers it). */
  search?: {
    id: string;
    label: string;
    placeholder: string;
    value: string;
    onChange: (value: string) => void;
  };
  refreshLabel: string;
  onRefresh: () => void;
  isRefreshing: boolean;
  children?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="flex w-full items-center gap-2 sm:w-auto">
        {search ? (
          <InputGroup className="h-9 min-w-0 flex-1 max-md:h-11 sm:w-72 sm:flex-none">
            <InputGroupAddon>
              <HugeiconsIcon icon={Search01Icon} strokeWidth={2} aria-hidden />
            </InputGroupAddon>
            <InputGroupInput
              id={search.id}
              type="search"
              aria-label={search.label}
              placeholder={search.placeholder}
              value={search.value}
              onChange={(e) => search.onChange(e.target.value)}
            />
          </InputGroup>
        ) : null}
        <Button
          type="button"
          variant="outline"
          size="icon-sm"
          className="max-md:size-11"
          aria-label={refreshLabel}
          disabled={isRefreshing}
          onClick={onRefresh}
        >
          <HugeiconsIcon
            icon={RefreshIcon}
            strokeWidth={2}
            aria-hidden
            className={isRefreshing ? "motion-safe:animate-spin" : undefined}
          />
        </Button>
      </div>
      {children}
      {actions ? (
        <div className="ms-auto flex items-center gap-2">{actions}</div>
      ) : null}
    </div>
  );
}
