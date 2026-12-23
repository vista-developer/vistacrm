"use client";

import type { ReactNode } from "react";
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
import { usePermission } from "@/hooks/usePermission";
import { cn } from "@/lib/utils";

const HEAD = "h-10 text-xs font-medium text-muted-foreground";

export function catalogHandleId(prefix: string, id: string): string {
  return `${prefix}-handle-${id}`;
}

export function catalogActionsId(prefix: string, id: string): string {
  return `${prefix}-actions-${id}`;
}

export type CatalogRowItem = {
  id: string;
  name: string;
  actions: { edit: boolean; archive: boolean; delete: boolean };
};

export type CatalogColumn<T> = {
  key: string;
  header: string;
  /** Classes for the head and the cells, for example `max-md:hidden` or `text-end`. */
  className?: string;
  cell: (item: T) => ReactNode;
};

/**
 * The dense, draggable list behind Services and Packages (the lead sources list pattern): a
 * handle (only when the reader may edit and the list is the active one), the columns, and a row
 * menu. Drag, Move up and Move down, and the announcements work as in the other settings lists.
 * An archived list has no handle; its menu has Unarchive and Delete.
 */
export function CatalogTable<T extends CatalogRowItem>({
  idPrefix,
  label,
  noun,
  items,
  columns,
  archived = false,
  busy,
  reorderDisabled,
  onEdit,
  onMove,
  onReorder,
  onArchive,
  onUnarchive,
  onDelete,
}: {
  /** Names ids and the drag context, for example "service". */
  idPrefix: string;
  /** The table's accessible name and the noun in announcements, for example "Services". */
  label: string;
  noun: string;
  items: T[];
  columns: CatalogColumn<T>[];
  archived?: boolean;
  /** True while a change is being saved. */
  busy: boolean;
  /** True while saving or fetching: dragging and Move up/down are off. */
  reorderDisabled: boolean;
  onEdit: (item: T) => void;
  onMove: (item: T, direction: -1 | 1) => void;
  onReorder: (item: T, toIndex: number) => void;
  onArchive: (item: T) => void;
  onUnarchive: (item: T) => void;
  onDelete: (item: T) => void;
}) {
  const canDelete = usePermission("CATALOG", "delete");
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  const sortable = !archived && items.some((item) => item.actions.edit);
  const menu = items.some(
    (item) => item.actions.edit || item.actions.archive || canDelete,
  );
  const ids = items.map((s) => s.id);
  const nameOf = (id: string | number) =>
    items.find((s) => s.id === id)?.name ?? noun;
  const positionOf = (id: string | number) => ids.indexOf(String(id)) + 1;
  const total = items.length;

  // Screen reader announcements use the name and its position, never the id.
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
    const item = items.find((s) => s.id === active.id);
    const toIndex = ids.indexOf(String(over.id));
    if (!item || toIndex < 0) return;
    onReorder(item, toIndex);
  }

  return (
    <DndContext
      id={`${idPrefix}-${archived ? "archived" : "active"}-reorder`}
      sensors={sensors}
      collisionDetection={closestCenter}
      accessibility={{
        announcements,
        screenReaderInstructions: {
          draggable: `To pick up a ${noun}, press space or enter. Use the up and down arrow keys to move it, space or enter to drop it, and escape to cancel.`,
        },
      }}
      onDragEnd={handleDragEnd}
    >
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        <Table aria-label={label}>
          <TableHeader>
            <TableRow className="border-border/60 hover:bg-transparent">
              {sortable ? (
                <TableHead className={cn(HEAD, "w-10")}>
                  <span className="sr-only">Reorder</span>
                </TableHead>
              ) : null}
              {columns.map((column) => (
                <TableHead key={column.key} className={cn(HEAD, column.className)}>
                  {column.header}
                </TableHead>
              ))}
              {menu ? (
                <TableHead className={cn(HEAD, "w-12")}>
                  <span className="sr-only">Actions</span>
                </TableHead>
              ) : null}
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((item, index) => (
              <CatalogRow
                key={item.id}
                idPrefix={idPrefix}
                item={item}
                columns={columns}
                archived={archived}
                sortable={sortable}
                menu={menu}
                canDelete={canDelete}
                isFirst={index === 0}
                isLast={index === items.length - 1}
                busy={busy}
                reorderDisabled={reorderDisabled}
                onEdit={onEdit}
                onMove={onMove}
                onArchive={onArchive}
                onUnarchive={onUnarchive}
                onDelete={onDelete}
              />
            ))}
          </TableBody>
        </Table>
      </SortableContext>
    </DndContext>
  );
}

function CatalogRow<T extends CatalogRowItem>({
  idPrefix,
  item,
  columns,
  archived,
  sortable,
  menu,
  canDelete,
  isFirst,
  isLast,
  busy,
  reorderDisabled,
  onEdit,
  onMove,
  onArchive,
  onUnarchive,
  onDelete,
}: {
  idPrefix: string;
  item: T;
  columns: CatalogColumn<T>[];
  archived: boolean;
  sortable: boolean;
  menu: boolean;
  canDelete: boolean;
  isFirst: boolean;
  isLast: boolean;
  busy: boolean;
  reorderDisabled: boolean;
  onEdit: (item: T) => void;
  onMove: (item: T, direction: -1 | 1) => void;
  onArchive: (item: T) => void;
  onUnarchive: (item: T) => void;
  onDelete: (item: T) => void;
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
    id: item.id,
    disabled: reorderDisabled || !item.actions.edit || archived,
    // Nothing animates after the drop: the list is already in its new order.
    animateLayoutChanges: () => false,
  });
  const { actions } = item;
  const showMenu = actions.edit || actions.archive || canDelete;

  return (
    <TableRow
      ref={setNodeRef}
      style={{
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
      {sortable ? (
        <TableCell className="w-10 py-0 pe-0">
          {actions.edit ? (
            <Button
              ref={setActivatorNodeRef}
              id={catalogHandleId(idPrefix, item.id)}
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={`Reorder ${item.name}`}
              className={cn(
                "touch-none text-muted-foreground",
                reorderDisabled
                  ? "cursor-not-allowed"
                  : "cursor-grab active:cursor-grabbing",
              )}
              {...attributes}
              {...listeners}
            >
              <HugeiconsIcon icon={DragDropVerticalIcon} strokeWidth={2} />
            </Button>
          ) : null}
        </TableCell>
      ) : null}
      {columns.map((column) => (
        <TableCell key={column.key} className={cn("py-1.5", column.className)}>
          {column.cell(item)}
        </TableCell>
      ))}
      {menu ? (
        <TableCell className="py-0">
          {showMenu ? (
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button
                    id={catalogActionsId(idPrefix, item.id)}
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Actions for ${item.name}`}
                  />
                }
              >
                <HugeiconsIcon icon={MoreHorizontalIcon} strokeWidth={2} />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52">
                {actions.edit || actions.archive ? (
                  <DropdownMenuGroup>
                    {archived ? (
                      actions.archive ? (
                        <DropdownMenuItem
                          disabled={busy}
                          onClick={() => onUnarchive(item)}
                        >
                          Unarchive
                        </DropdownMenuItem>
                      ) : null
                    ) : (
                      <>
                        {actions.edit ? (
                          <>
                            <DropdownMenuItem onClick={() => onEdit(item)}>
                              Edit
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              disabled={reorderDisabled || isFirst}
                              onClick={() => onMove(item, -1)}
                            >
                              Move up
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              disabled={reorderDisabled || isLast}
                              onClick={() => onMove(item, 1)}
                            >
                              Move down
                            </DropdownMenuItem>
                          </>
                        ) : null}
                        {actions.archive ? (
                          <DropdownMenuItem
                            disabled={busy}
                            onClick={() => onArchive(item)}
                          >
                            Archive
                          </DropdownMenuItem>
                        ) : null}
                      </>
                    )}
                  </DropdownMenuGroup>
                ) : null}
                {canDelete ? (
                  <>
                    {actions.edit || actions.archive ? (
                      <DropdownMenuSeparator />
                    ) : null}
                    <DropdownMenuGroup>
                      {actions.delete ? (
                        <DropdownMenuItem
                          variant="destructive"
                          onClick={() => onDelete(item)}
                        >
                          Delete
                        </DropdownMenuItem>
                      ) : (
                        <DropdownMenuItem disabled>
                          <span className="flex flex-col">
                            <span>Delete</span>
                            <span className="text-xs text-muted-foreground">
                              In use. Archive it instead
                            </span>
                          </span>
                        </DropdownMenuItem>
                      )}
                    </DropdownMenuGroup>
                  </>
                ) : null}
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
        </TableCell>
      ) : null}
    </TableRow>
  );
}
