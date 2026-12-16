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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { SortHead } from "@/components/common/SortHead";
import { TagBadge } from "@/components/common/TagBadge";
import { cn } from "@/lib/utils";
import type { ManagedTag, TagSort } from "@/types";

const HEAD = "h-10 text-xs font-medium text-muted-foreground";

/** A count, or "Hidden" when the caller may not see that module. Never 0 for a hidden count. */
function Count({ value }: { value: number | null }) {
  return value === null ? (
    <span className="text-muted-foreground">Hidden</span>
  ) : (
    value
  );
}

export function TagTable({
  tags,
  sort,
  onSort,
  onEdit,
  onMerge,
  onDelete,
}: {
  tags: ManagedTag[];
  sort: TagSort;
  onSort: (next: TagSort) => void;
  onEdit: (tag: ManagedTag) => void;
  onMerge: (tag: ManagedTag) => void;
  onDelete: (tag: ManagedTag) => void;
}) {
  return (
    <Table aria-label="Tags">
      <TableHeader>
        <TableRow className="border-border/60 hover:bg-transparent">
          <SortHead
            label="Tag"
            sortKey="name"
            sort={sort}
            onSort={onSort}
            className="md:static md:bg-transparent"
          />
          <TableHead className={cn(HEAD, "text-end")}>Companies</TableHead>
          <TableHead className={cn(HEAD, "text-end")}>Contacts</TableHead>
          <TableHead className={cn(HEAD, "text-end")}>Leads</TableHead>
          <TableHead className={cn(HEAD, "text-end")}>Deals</TableHead>
          <TableHead className={cn(HEAD, "w-12")}>
            <span className="sr-only">Actions</span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {tags.map((tag) => (
          <TableRow
            key={tag.id}
            className="h-11 border-border/60 hover:bg-muted/40"
          >
            <TableCell className="py-0">
              <TagBadge tag={tag} className="max-w-64" />
            </TableCell>
            <TableCell className="py-0 text-end tabular-nums">
              <Count value={tag.usage.companies} />
            </TableCell>
            <TableCell className="py-0 text-end tabular-nums">
              <Count value={tag.usage.contacts} />
            </TableCell>
            <TableCell className="py-0 text-end tabular-nums">
              <Count value={tag.usage.leads} />
            </TableCell>
            <TableCell className="py-0 text-end tabular-nums">
              <Count value={tag.usage.deals} />
            </TableCell>
            <TableCell className="py-0">
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Actions for ${tag.name}`}
                    />
                  }
                >
                  <HugeiconsIcon icon={MoreHorizontalIcon} strokeWidth={2} />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  <DropdownMenuGroup>
                    <DropdownMenuItem onClick={() => onEdit(tag)}>
                      Edit
                    </DropdownMenuItem>
                    {tag.actions.merge ? (
                      <DropdownMenuItem onClick={() => onMerge(tag)}>
                        Merge into another tag
                      </DropdownMenuItem>
                    ) : null}
                  </DropdownMenuGroup>
                  {tag.actions.delete ? (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuGroup>
                        <DropdownMenuItem
                          variant="destructive"
                          onClick={() => onDelete(tag)}
                        >
                          Delete
                        </DropdownMenuItem>
                      </DropdownMenuGroup>
                    </>
                  ) : null}
                </DropdownMenuContent>
              </DropdownMenu>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
