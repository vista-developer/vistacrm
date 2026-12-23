"use client";

import { HugeiconsIcon } from "@hugeicons/react";
import { Layout3ColumnIcon } from "@hugeicons/core-free-icons";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

/** "Columns" button with a checkbox menu. Stays open while toggling. Pair with `useColumnVisibility`. */
export function ColumnsMenu<K extends string>({
  columns,
  isVisible,
  onToggle,
  onReset,
  isDefault,
}: {
  columns: readonly { key: K; label: string }[];
  isVisible: (key: K) => boolean;
  onToggle: (key: K, visible: boolean) => void;
  onReset: () => void;
  isDefault: boolean;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="max-md:h-11"
          />
        }
      >
        <HugeiconsIcon
          icon={Layout3ColumnIcon}
          strokeWidth={2}
          data-icon="inline-start"
          aria-hidden
        />
        Columns
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Show columns</DropdownMenuLabel>
          {columns.map((column) => (
            <DropdownMenuCheckboxItem
              key={column.key}
              checked={isVisible(column.key)}
              closeOnClick={false}
              onCheckedChange={(checked) => onToggle(column.key, checked)}
            >
              {column.label}
            </DropdownMenuCheckboxItem>
          ))}
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          closeOnClick={false}
          disabled={isDefault}
          onClick={onReset}
        >
          Reset columns
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
