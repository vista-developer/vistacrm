"use client";

import { HugeiconsIcon } from "@hugeicons/react";
import { MoreHorizontalIcon } from "@hugeicons/core-free-icons";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { usePermission } from "@/hooks/usePermission";
import type { ClientServiceItem } from "@/types";

/** What can be done to a client service from its row or sheet. */
export type ClientServiceAction =
  | "change"
  | "assign"
  | "pause"
  | "resume"
  | "end";

export type ClientServiceActionHandler = (
  action: ClientServiceAction,
  service: ClientServiceItem,
) => void;

/**
 * Which actions to offer: the server's `actions` flags AND the matching Client services right
 * (presentation only; the server decides). Change and Resume need Add, Pause and End need Delete,
 * Reassign needs Assign.
 */
export function useAllowedServiceActions(
  service: ClientServiceItem,
): Record<ClientServiceAction, boolean> {
  const canCreate = usePermission("CLIENT_SERVICES", "create");
  const canAssign = usePermission("CLIENT_SERVICES", "assign");
  const canDelete = usePermission("CLIENT_SERVICES", "delete");
  const { actions } = service;
  return {
    change: actions.change && canCreate,
    assign: actions.assign && canAssign,
    pause: actions.pause && canDelete,
    resume: actions.resume && canCreate,
    end: actions.end && canDelete,
  };
}

/** The "Actions for <service>" menu on a row of the client's Services tab. */
export function ClientServiceActionsMenu({
  service,
  onAction,
}: {
  service: ClientServiceItem;
  onAction: ClientServiceActionHandler;
}) {
  const allowed = useAllowedServiceActions(service);
  const any = Object.values(allowed).some(Boolean);
  if (!any) return null;
  const name = `${service.service.name}`;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="icon-sm"
            className="max-md:size-11"
            aria-label={`Actions for ${name}`}
          />
        }
      >
        <HugeiconsIcon icon={MoreHorizontalIcon} strokeWidth={2} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        <DropdownMenuGroup>
          {allowed.change ? (
            <DropdownMenuItem
              className="max-md:min-h-11"
              onClick={() => onAction("change", service)}
            >
              Change
            </DropdownMenuItem>
          ) : null}
          {allowed.assign ? (
            <DropdownMenuItem
              className="max-md:min-h-11"
              onClick={() => onAction("assign", service)}
            >
              Reassign
            </DropdownMenuItem>
          ) : null}
          {allowed.resume ? (
            <DropdownMenuItem
              className="max-md:min-h-11"
              onClick={() => onAction("resume", service)}
            >
              Resume
            </DropdownMenuItem>
          ) : null}
        </DropdownMenuGroup>
        {allowed.pause || allowed.end ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              {allowed.pause ? (
                <DropdownMenuItem
                  className="max-md:min-h-11"
                  onClick={() => onAction("pause", service)}
                >
                  Pause
                </DropdownMenuItem>
              ) : null}
              {allowed.end ? (
                <DropdownMenuItem
                  variant="destructive"
                  className="max-md:min-h-11"
                  onClick={() => onAction("end", service)}
                >
                  End
                </DropdownMenuItem>
              ) : null}
            </DropdownMenuGroup>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
