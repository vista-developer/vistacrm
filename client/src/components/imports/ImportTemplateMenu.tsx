"use client";

import { HugeiconsIcon } from "@hugeicons/react";
import {
  ArrowDown01Icon,
  Download04Icon,
  Loading03Icon,
} from "@hugeicons/core-free-icons";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useImportTemplate } from "@/hooks/useImportTemplate";
import type { ImportTarget } from "@/types";

/** "Download template": an empty Excel or CSV file with the import's column headings. */
export function ImportTemplateMenu({
  entity,
  disabled,
}: {
  entity: ImportTarget;
  disabled?: boolean;
}) {
  const template = useImportTemplate(entity);
  return (
    <div className="flex flex-col items-start gap-2">
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="max-md:h-11"
              disabled={disabled || template.downloading}
            />
          }
        >
          <HugeiconsIcon
            icon={template.downloading ? Loading03Icon : Download04Icon}
            strokeWidth={2}
            data-icon="inline-start"
            aria-hidden
            className={template.downloading ? "motion-safe:animate-spin" : undefined}
          />
          Download template
          <HugeiconsIcon
            icon={ArrowDown01Icon}
            strokeWidth={2}
            data-icon="inline-end"
            aria-hidden
          />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-56">
          <DropdownMenuGroup>
            <DropdownMenuItem
              onClick={() => {
                template.clearError();
                void template.get("xlsx");
              }}
            >
              Excel template (.xlsx)
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => {
                template.clearError();
                void template.get("csv");
              }}
            >
              CSV template
            </DropdownMenuItem>
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      {template.error ? (
        <p role="alert" className="text-sm text-destructive">
          {template.error}
        </p>
      ) : null}
    </div>
  );
}
