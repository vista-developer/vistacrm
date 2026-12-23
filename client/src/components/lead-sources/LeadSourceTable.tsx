"use client";

import { HugeiconsIcon } from "@hugeicons/react";
import {
  DragDropVerticalIcon,
  MoreHorizontalIcon,
} from "@hugeicons/core-free-icons";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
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
import { cn } from "@/lib/utils";
import type { LeadSource } from "@/types";

const HEAD = "h-10 text-xs font-medium text-muted-foreground";

export function leadSourceActionsId(id: string): string {
  return `lead-source-actions-${id}`;
}

export function leadSourceHandleId(id: string): string {
  return `lead-source-handle-${id}`;
}

export function LeadSourceTable({
  sources,
  busy,
  reorderDisabled,
  onRename,
  onMove,
  onReorder,
  onToggleActive,
  onDelete,
}: {
  sources: LeadSource[];
  /** True while a change is being saved. Dragging and the move items are off then. */
  busy: boolean;
  /** True while saving or fetching: dragging and Move up/down are off. */
  reorderDisabled: boolean;
  onRename: (source: LeadSource) => void;
  /** Move up or down from the row menu. */
  onMove: (source: LeadSource, direction: -1 | 1) => void;
  /** Dropped on another row: move `source` to the zero based `toIndex`. */
  onReorder: (source: LeadSource, toIndex: number) => void;
  onToggleActive: (source: LeadSource) => void;
  onDelete: (source: LeadSource) => void;
}) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  const ids = sources.map((s) => s.id);
  const nameOf = (id: string | number) =>
    sources.find((s) => s.id === id)?.name ?? "Lead source";
  const positionOf = (id: string | number) => ids.indexOf(String(id)) + 1;
  const total = sources.length;

  // Screen reader announcements use the source name and its position, never the id.
  const announcements: Announcements = {
    onDragStart: ({ active }) =>
      `Picked up ${nameOf(active.id)}, position ${positionOf(active.id)} of ${total}.`,
    onDragOver: ({ active, over }) =>
      over
        ? `${nameOf(active.id)} is over position ${positionOf(over.id)} of ${total}.`
        : undefined,
    onDragEnd: ({ active, over }) =>
      over && over.id !== active.id
        ? `${nameOf(active.id)} dropped at position ${positionOf(over.id)} of ${total}.`
        : `${nameOf(active.id)} dropped. Position unchanged.`,
    onDragCancel: ({ active }) =>
      `Reordering cancelled. ${nameOf(active.id)} is back at position ${positionOf(active.id)} of ${total}.`,
  };

  function handleDragEnd({ active, over }: DragEndEvent) {
    if (reorderDisabled || !over || active.id === over.id) return;
    const source = sources.find((s) => s.id === active.id);
    const toIndex = ids.indexOf(String(over.id));
    if (!source || toIndex < 0) return;
    onReorder(source, toIndex);
  }

  // The context renders hidden helper elements, so it stays outside the table. The id keeps the
  // generated attributes the same on the server and in the browser.
  return (
    <DndContext
      id="lead-sources-reorder"
      sensors={sensors}
      collisionDetection={closestCenter}
      accessibility={{
        announcements,
        screenReaderInstructions: {
          draggable:
            "To pick up a lead source, press space or enter. Use the up and down arrow keys to move it, space or enter to drop it, and escape to cancel.",
        },
      }}
      onDragEnd={handleDragEnd}
    >
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        <Table aria-label="Lead sources">
          <TableHeader>
            <TableRow className="border-border/60 hover:bg-transparent">
              <TableHead className={cn(HEAD, "w-10")}>
                <span className="sr-only">Reorder</span>
              </TableHead>
              <TableHead className={HEAD}>Name</TableHead>
              <TableHead className={HEAD}>Status</TableHead>
              <TableHead className={cn(HEAD, "w-12")}>
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {sources.map((source, index) => (
              <SourceRow
                key={source.id}
                source={source}
                isFirst={index === 0}
                isLast={index === sources.length - 1}
                busy={busy}
                reorderDisabled={reorderDisabled}
                onRename={onRename}
                onMove={onMove}
                onToggleActive={onToggleActive}
                onDelete={onDelete}
              />
            ))}
          </TableBody>
        </Table>
      </SortableContext>
    </DndContext>
  );
}

function SourceRow({
  source,
  isFirst,
  isLast,
  busy,
  reorderDisabled,
  onRename,
  onMove,
  onToggleActive,
  onDelete,
}: {
  source: LeadSource;
  isFirst: boolean;
  isLast: boolean;
  busy: boolean;
  reorderDisabled: boolean;
  onRename: (source: LeadSource) => void;
  onMove: (source: LeadSource, direction: -1 | 1) => void;
  onToggleActive: (source: LeadSource) => void;
  onDelete: (source: LeadSource) => void;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: source.id,
    disabled: reorderDisabled,
    // Rows slide aside during a drag, but nothing animates after the drop: the list is already
    // in its new order, so an animation from the old place would show as a jump.
    animateLayoutChanges: () => false,
  });

  return (
    <TableRow
      ref={setNodeRef}
      style={{
        // Only up and down; x stays 0.
        transform: transform
          ? `translate3d(0, ${Math.round(transform.y)}px, 0)`
          : undefined,
        transition,
      }}
      className={cn(
        "h-11 border-border/60 hover:bg-muted/40",
        isDragging && "relative z-10 bg-muted shadow-sm",
      )}
    >
      <TableCell className="w-10 py-0 pe-0">
        <Button
          ref={setActivatorNodeRef}
          id={leadSourceHandleId(source.id)}
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={`Reorder ${source.name}`}
          className={cn(
            "touch-none text-muted-foreground",
            reorderDisabled ? "cursor-not-allowed" : "cursor-grab active:cursor-grabbing",
          )}
          {...attributes}
          {...listeners}
        >
          <HugeiconsIcon icon={DragDropVerticalIcon} strokeWidth={2} />
        </Button>
      </TableCell>
      <TableCell className="py-0">
        <span
          title={source.name}
          className={cn(
            "block max-w-64 truncate font-medium",
            !source.isActive && "text-muted-foreground",
          )}
        >
          {source.name}
        </span>
      </TableCell>
      <TableCell
        className={cn("py-0", !source.isActive && "text-muted-foreground")}
      >
        {source.isActive ? "Active" : "Inactive"}
      </TableCell>
      <TableCell className="py-0">
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                id={leadSourceActionsId(source.id)}
                variant="ghost"
                size="icon-sm"
                aria-label={`Actions for ${source.name}`}
              />
            }
          >
            <HugeiconsIcon icon={MoreHorizontalIcon} strokeWidth={2} />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-48">
            <DropdownMenuGroup>
              <DropdownMenuItem onClick={() => onRename(source)}>
                Rename
              </DropdownMenuItem>
              <DropdownMenuItem
                disabled={reorderDisabled || isFirst}
                onClick={() => onMove(source, -1)}
              >
                Move up
              </DropdownMenuItem>
              <DropdownMenuItem
                disabled={reorderDisabled || isLast}
                onClick={() => onMove(source, 1)}
              >
                Move down
              </DropdownMenuItem>
              <DropdownMenuItem
                disabled={busy}
                onClick={() => onToggleActive(source)}
              >
                {source.isActive ? "Deactivate" : "Activate"}
              </DropdownMenuItem>
            </DropdownMenuGroup>
            {source.actions.delete ? (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuGroup>
                  <DropdownMenuItem
                    variant="destructive"
                    onClick={() => onDelete(source)}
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
  );
}
