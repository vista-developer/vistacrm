"use client";

import { HugeiconsIcon } from "@hugeicons/react";
import { MoreHorizontalIcon } from "@hugeicons/core-free-icons";
import { skipToken } from "@reduxjs/toolkit/query";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Switch } from "@/components/ui/switch";
import { usePermission } from "@/hooks/usePermission";
import { describeAudience, describeRule } from "@/lib/reminders";
import { cn } from "@/lib/utils";
import { useListServicesQuery } from "@/store/api/catalogApi";
import type { ReminderRuleItem } from "@/types";

/** One reminder: what it says, who gets it, a switch and the Edit and Delete menu. */
export function ReminderRuleRow({
  rule,
  busy,
  onToggle,
  onEdit,
  onDelete,
  editLabel = "Edit",
}: {
  rule: ReminderRuleItem;
  busy: boolean;
  onToggle: (rule: ReminderRuleItem, isActive: boolean) => void;
  onEdit: (rule: ReminderRuleItem) => void;
  onDelete: (rule: ReminderRuleItem) => void;
  /** The menu word for changing it ("Change" for the client schedule). */
  editLabel?: string;
}) {
  const text = describeRule(rule);
  // Names of the services the rule is limited to; only people who may read the catalog get them.
  const canReadCatalog = usePermission("CATALOG", "view");
  const limited = rule.serviceIds.length > 0;
  const { data: catalog } = useListServicesQuery(
    canReadCatalog && limited ? undefined : skipToken,
  );
  const serviceNames = catalog
    ? new Map(catalog.items.map((service) => [service.id, service.name]))
    : undefined;
  const showMenu = rule.actions.edit || rule.actions.delete;
  return (
    <li className="flex items-center gap-3 py-3 first:pt-0">
      <div className="grid min-w-0 flex-1 gap-0.5">
        <p
          className={cn(
            "text-sm font-medium",
            !rule.isActive && "text-muted-foreground",
          )}
        >
          {text}
        </p>
        <p className="text-sm text-muted-foreground">{describeAudience(rule, serviceNames)}</p>
      </div>
      <Switch
        checked={rule.isActive}
        disabled={!rule.actions.edit || busy}
        aria-label={`Reminder on: ${text}`}
        onCheckedChange={(next) => onToggle(rule, next)}
      />
      {showMenu ? (
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={`Actions for ${text}`}
              />
            }
          >
            <HugeiconsIcon icon={MoreHorizontalIcon} />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-40">
            {rule.actions.edit ? (
              <DropdownMenuItem onClick={() => onEdit(rule)}>{editLabel}</DropdownMenuItem>
            ) : null}
            {rule.actions.delete ? (
              <>
                {rule.actions.edit ? <DropdownMenuSeparator /> : null}
                <DropdownMenuItem
                  variant="destructive"
                  onClick={() => onDelete(rule)}
                >
                  Delete
                </DropdownMenuItem>
              </>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
    </li>
  );
}
