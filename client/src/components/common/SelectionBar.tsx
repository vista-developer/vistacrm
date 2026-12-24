"use client";

import { HugeiconsIcon } from "@hugeicons/react";
import { Download04Icon, UserSwitchIcon } from "@hugeicons/core-free-icons";
import { PermissionGate } from "@/components/auth/PermissionGate";
import { Button } from "@/components/ui/button";
import type { PermissionModule } from "@/types";

/**
 * Replaces the `ListToolbar` row while rows are ticked. The filter panel or chips below stay.
 * It keeps the toolbar's height (on phones the toolbar is two rows, so the bar reserves two)
 * so rows do not jump under the pointer.
 *
 * Ticked rows can be exported (`onExport`, with the module whose Export right gates it) and
 * reassigned. Reassigning acts only on the ticked rows that allow it: `reassignable` is how many
 * they are, the button says so when it is fewer than `count`, and it is hidden when there are none.
 */
export function SelectionBar({
  count,
  reassignable = count,
  onChangeOwner,
  onExport,
  exportModule,
  onClear,
}: {
  count: number;
  reassignable?: number;
  onChangeOwner?: () => void;
  onExport?: () => void;
  /** The module whose Export right shows the Export button. */
  exportModule?: PermissionModule;
  onClear: () => void;
}) {
  const showReassign = onChangeOwner !== undefined && reassignable > 0;
  return (
    <div className="flex min-h-8 items-center gap-2 max-md:min-h-11 max-sm:min-h-20">
      <p
        role="status"
        className="text-sm font-medium whitespace-nowrap tabular-nums"
      >
        {count} selected
      </p>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="max-md:h-11"
        onClick={onClear}
      >
        Clear
      </Button>
      <div className="ms-auto flex items-center gap-2">
        {onExport && exportModule ? (
          <PermissionGate module={exportModule} action="export">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="max-md:h-11"
              onClick={onExport}
            >
              <HugeiconsIcon
                icon={Download04Icon}
                strokeWidth={2}
                data-icon="inline-start"
              />
              Export
            </Button>
          </PermissionGate>
        ) : null}
        {showReassign ? (
          <Button
            type="button"
            size="sm"
            className="max-md:h-11"
            onClick={onChangeOwner}
          >
            <HugeiconsIcon
              icon={UserSwitchIcon}
              strokeWidth={2}
              data-icon="inline-start"
            />
            {reassignable < count ? `Reassign (${reassignable})` : "Reassign"}
          </Button>
        ) : null}
      </div>
    </div>
  );
}
