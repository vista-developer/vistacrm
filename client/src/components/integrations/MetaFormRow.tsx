"use client";

import { HugeiconsIcon } from "@hugeicons/react";
import { MoreHorizontalIcon } from "@hugeicons/core-free-icons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Switch } from "@/components/ui/switch";
import { META_FORM_PROBLEM_TEXT } from "@/lib/integrations";
import { fullDateTime, relativeTime } from "@/lib/relative-time";
import type { MetaFormItem } from "@/types";

/** Facebook's own status word as a person would say it ("Archived at Facebook"). */
function metaStatusText(status: string): string | null {
  const key = status.toUpperCase();
  if (key === "ACTIVE") return null;
  const word = key.charAt(0) + key.slice(1).toLowerCase();
  return `${word} at Facebook`;
}

/** One form in a dense `divide-y` list: switch, where leads go, who holds them, problems. */
export function MetaFormRow({
  form,
  canConfigure,
  busy,
  onToggle,
  onOpenSettings,
}: {
  form: MetaFormItem;
  canConfigure: boolean;
  busy: boolean;
  onToggle: (form: MetaFormItem, next: boolean) => void;
  onOpenSettings: (form: MetaFormItem) => void;
}) {
  const statusText = metaStatusText(form.metaStatus);
  return (
    <li className="grid gap-x-4 gap-y-1 py-3 sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:items-start">
      <Switch
        checked={form.enabled}
        disabled={!canConfigure || busy}
        aria-label={`Receive leads from ${form.name}`}
        onCheckedChange={(next) => onToggle(form, next)}
        className="mt-0.5"
      />
      <div className="min-w-0 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium wrap-anywhere">{form.name}</span>
          {statusText ? <Badge variant="outline">{statusText}</Badge> : null}
        </div>
        <p className="text-sm text-muted-foreground wrap-anywhere">
          {form.source ? form.source.name : "Default Meta lead source"}
          {form.holdingOwner ? (
            <>
              {" · "}Waits with {form.holdingOwner.name}
              {form.holdingOwner.isActive ? "" : " (inactive)"} until assigned
            </>
          ) : null}
        </p>
        {form.problems.length > 0 ? (
          <ul className="text-sm text-destructive">
            {form.problems.map((problem) => (
              <li key={problem}>{META_FORM_PROBLEM_TEXT[problem]}</li>
            ))}
          </ul>
        ) : null}
        <p className="text-xs text-muted-foreground tabular-nums">
          {form.leadsAdded} {form.leadsAdded === 1 ? "lead" : "leads"} added
          {form.lastLeadAt ? (
            <>
              {" · last "}
              <time
                dateTime={form.lastLeadAt}
                title={fullDateTime(form.lastLeadAt)}
              >
                {relativeTime(form.lastLeadAt)}
              </time>
            </>
          ) : null}
        </p>
      </div>
      {canConfigure ? (
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                type="button"
                variant="outline"
                size="icon-sm"
                className="max-md:size-11"
                aria-label={`Options for ${form.name}`}
              />
            }
          >
            <HugeiconsIcon icon={MoreHorizontalIcon} />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onClick={() => onOpenSettings(form)}>
              Settings
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
    </li>
  );
}
