"use client";

import { HugeiconsIcon } from "@hugeicons/react";
import { UserSwitchIcon } from "@hugeicons/core-free-icons";
import { Button } from "@/components/ui/button";

/**
 * Replaces the `ListToolbar` row while rows are ticked. The filter panel or chips below stay.
 * It keeps the toolbar's height (on phones the toolbar is two rows, so the bar reserves two)
 * so rows do not jump under the pointer.
 */
export function SelectionBar({
  count,
  onChangeOwner,
  onClear,
}: {
  count: number;
  onChangeOwner: () => void;
  onClear: () => void;
}) {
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
          Reassign
        </Button>
      </div>
    </div>
  );
}
