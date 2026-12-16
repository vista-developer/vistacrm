"use client";

import { HugeiconsIcon } from "@hugeicons/react";
import { MoreHorizontalIcon } from "@hugeicons/core-free-icons";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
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
import type { TeamSummary } from "@/types";

export function TeamTable({
  teams,
  onEdit,
  onMembers,
  onDelete,
}: {
  teams: TeamSummary[];
  onEdit: (team: TeamSummary) => void;
  onMembers: (team: TeamSummary) => void;
  onDelete: (team: TeamSummary) => void;
}) {
  return (
    <div className="overflow-x-auto">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Name</TableHead>
            <TableHead>Manager</TableHead>
            <TableHead className="text-end">Members</TableHead>
            <TableHead className="w-12">
              <span className="sr-only">Actions</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {teams.map((team) => {
            const hasAction = team.actions.edit || team.actions.delete;
            return (
              <TableRow key={team.id}>
                <TableCell className="font-medium">{team.name}</TableCell>
                <TableCell>
                  {team.manager.name}
                  {team.manager.isActive ? null : (
                    <span className="text-muted-foreground"> (inactive)</span>
                  )}
                </TableCell>
                <TableCell className="text-end tabular-nums">
                  {team.memberCount}
                </TableCell>
                <TableCell>
                  {hasAction ? (
                    <DropdownMenu>
                      <DropdownMenuTrigger
                        render={
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label={`Actions for ${team.name}`}
                          />
                        }
                      >
                        <HugeiconsIcon
                          icon={MoreHorizontalIcon}
                          strokeWidth={2}
                        />
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-48">
                        <DropdownMenuGroup>
                          {team.actions.edit ? (
                            <>
                              <DropdownMenuItem onClick={() => onEdit(team)}>
                                Rename or change manager
                              </DropdownMenuItem>
                              <DropdownMenuItem onClick={() => onMembers(team)}>
                                Members
                              </DropdownMenuItem>
                            </>
                          ) : null}
                          {team.actions.delete ? (
                            <DropdownMenuItem
                              variant="destructive"
                              onClick={() => onDelete(team)}
                            >
                              Delete
                            </DropdownMenuItem>
                          ) : null}
                        </DropdownMenuGroup>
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
