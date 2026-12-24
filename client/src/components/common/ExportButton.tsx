"use client";

import { HugeiconsIcon } from "@hugeicons/react";
import { Download04Icon } from "@hugeicons/core-free-icons";
import { PermissionGate } from "@/components/auth/PermissionGate";
import { Button } from "@/components/ui/button";
import type { PermissionModule } from "@/types";

/**
 * "Export" in a list toolbar: opens the export dialog. Shown only to readers with the module's
 * Export right (the API enforces it). Icon only below `sm`; disabled while the list has no rows.
 */
export function ExportButton({
  module,
  disabled,
  onClick,
}: {
  module: PermissionModule;
  /** True while the list has no rows. */
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <PermissionGate module={module} action="export">
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="max-md:h-11 max-sm:w-11"
        aria-label="Export"
        disabled={disabled}
        onClick={onClick}
      >
        <HugeiconsIcon
          icon={Download04Icon}
          strokeWidth={2}
          data-icon="inline-start"
          aria-hidden
        />
        <span className="max-sm:sr-only">Export</span>
      </Button>
    </PermissionGate>
  );
}
