"use client";

import { HugeiconsIcon } from "@hugeicons/react";
import { MoreHorizontalIcon } from "@hugeicons/core-free-icons";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { UserStatusBadge } from "@/components/users/UserStatusBadge";
import type { UserSummary } from "@/types";

export function UserTable({
  users,
  onEdit,
  onAssign,
  onStatus,
  onResend,
  onMove,
}: {
  users: UserSummary[];
  onEdit: (user: UserSummary) => void;
  onAssign: (user: UserSummary) => void;
  onStatus: (user: UserSummary, mode: "deactivate" | "reactivate") => void;
  onResend: (user: UserSummary) => void;
  onMove?: (user: UserSummary) => void;
}) {
  return (
    <div className="overflow-x-auto">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Name</TableHead>
            <TableHead>Role</TableHead>
            <TableHead>Team</TableHead>
            <TableHead>Reports to</TableHead>
            <TableHead>Status</TableHead>
            <TableHead className="w-12">
              <span className="sr-only">Actions</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {users.map((user) => {
            const { actions } = user;
            const hasAction =
              actions.editDetails ||
              actions.editAssignment ||
              actions.changeStatus ||
              actions.resendInvite ||
              Boolean(onMove);
            return (
              <TableRow key={user.id}>
                <TableCell>
                  <div className="font-medium">{user.name}</div>
                  <div className="text-xs text-muted-foreground">
                    {user.email}
                  </div>
                </TableCell>
                <TableCell>{user.role.name}</TableCell>
                <TableCell>
                  {user.team?.name ?? (
                    <span className="text-muted-foreground">No team</span>
                  )}
                </TableCell>
                <TableCell>
                  {user.reportingManager ? (
                    <>
                      {user.reportingManager.name}
                      {user.reportingManager.isActive ? null : (
                        <span className="text-muted-foreground">
                          {" "}
                          (inactive)
                        </span>
                      )}
                    </>
                  ) : (
                    <span className="text-muted-foreground">None</span>
                  )}
                </TableCell>
                <TableCell>
                  <UserStatusBadge status={user.status} />
                </TableCell>
                <TableCell>
                  {hasAction || user.lockReason ? (
                    <DropdownMenu>
                      <DropdownMenuTrigger
                        render={
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label={`Actions for ${user.name}`}
                          />
                        }
                      >
                        <HugeiconsIcon
                          icon={MoreHorizontalIcon}
                          strokeWidth={2}
                        />
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-56">
                        {hasAction ? (
                          <DropdownMenuGroup>
                            {actions.editDetails ? (
                              <DropdownMenuItem onClick={() => onEdit(user)}>
                                Edit details
                              </DropdownMenuItem>
                            ) : null}
                            {actions.editAssignment ? (
                              <DropdownMenuItem onClick={() => onAssign(user)}>
                                Change role &amp; team
                              </DropdownMenuItem>
                            ) : null}
                            {actions.resendInvite ? (
                              <DropdownMenuItem onClick={() => onResend(user)}>
                                Resend invite
                              </DropdownMenuItem>
                            ) : null}
                            {onMove ? (
                              <DropdownMenuItem onClick={() => onMove(user)}>
                                Move records
                              </DropdownMenuItem>
                            ) : null}
                            {actions.changeStatus ? (
                              user.status === "INACTIVE" ? (
                                <DropdownMenuItem
                                  onClick={() => onStatus(user, "reactivate")}
                                >
                                  Reactivate
                                </DropdownMenuItem>
                              ) : (
                                <DropdownMenuItem
                                  variant="destructive"
                                  onClick={() => onStatus(user, "deactivate")}
                                >
                                  Deactivate
                                </DropdownMenuItem>
                              )
                            ) : null}
                          </DropdownMenuGroup>
                        ) : null}
                        {hasAction && user.lockReason ? (
                          <DropdownMenuSeparator />
                        ) : null}
                        {user.lockReason ? (
                          <DropdownMenuGroup>
                            <DropdownMenuLabel className="whitespace-normal">
                              {user.lockReason}
                            </DropdownMenuLabel>
                          </DropdownMenuGroup>
                        ) : null}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  ) : null}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}
