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
import { StageBadge } from "@/components/pipelines/StageBadge";
import { cn } from "@/lib/utils";
import type { PipelineStage } from "@/types";

const HEAD = "h-10 text-xs font-medium text-muted-foreground";

export function stageActionsId(id: string): string {
  return `stage-actions-${id}`;
}

export function stageHandleId(id: string): string {
  return `stage-handle-${id}`;
}

/** Chosen by type and key, never by name, so a renamed stage keeps its text. */
function usedFor(stage: PipelineStage, isFirst: boolean): string {
  if (stage.systemKey === "AWAITING_PAYMENT") return "After a quotation is accepted";
  if (stage.type === "WON") return "After the first payment";
  if (stage.type === "LOST") return "When a deal does not go ahead";
  return isFirst ? "New deals start here" : "";
}

export function StageTable({
  stages,
  reorderDisabled,
  onEdit,
  onMove,
  onReorder,
  onRemove,
}: {
  /** In display order: the movable stages first, then the fixed ones. */
  stages: PipelineStage[];
  /** True while saving or fetching: dragging and Move up/down are off. */
  reorderDisabled: boolean;
  onEdit: (stage: PipelineStage) => void;
  /** Move up or down from the row menu. */
  onMove: (stage: PipelineStage, direction: -1 | 1) => void;
  /** Dropped on another row: move `stage` to the zero based `toIndex` among the movable stages. */
  onReorder: (stage: PipelineStage, toIndex: number) => void;
  onRemove: (stage: PipelineStage) => void;
}) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  // Only the movable stages can be dragged; the fixed rows are plain rows below them.
  const movable = stages.filter((s) => s.actions.move);
  const ids = movable.map((s) => s.id);
  const nameOf = (id: string | number) =>
    stages.find((s) => s.id === id)?.name ?? "Stage";
  const positionOf = (id: string | number) => ids.indexOf(String(id)) + 1;
  const total = movable.length;

  // Screen reader announcements use the stage name and its position, never the id.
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
    const stage = movable.find((s) => s.id === active.id);
    const toIndex = ids.indexOf(String(over.id));
    if (!stage || toIndex < 0) return;
    onReorder(stage, toIndex);
  }

  // The context renders hidden helper elements, so it stays outside the table. The id keeps the
  // generated attributes the same on the server and in the browser.
  return (
    <DndContext
      id="stages-reorder"
      sensors={sensors}
      collisionDetection={closestCenter}
      accessibility={{
        announcements,
        screenReaderInstructions: {
          draggable:
            "To pick up a stage, press space or enter. Use the up and down arrow keys to move it, space or enter to drop it, and escape to cancel.",
        },
      }}
      onDragEnd={handleDragEnd}
    >
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        <Table aria-label="Deal stages">
          <TableHeader>
            <TableRow className="border-border/60 hover:bg-transparent">
              <TableHead className={cn(HEAD, "w-10")}>
                <span className="sr-only">Reorder</span>
              </TableHead>
              <TableHead className={HEAD}>Stage</TableHead>
              <TableHead className={cn(HEAD, "text-right")}>Chance to win</TableHead>
              <TableHead className={HEAD}>Used for</TableHead>
              <TableHead className={cn(HEAD, "w-12")}>
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {stages.map((stage, index) => {
              const position = ids.indexOf(stage.id);
              return stage.actions.move ? (
                <MovableRow
                  key={stage.id}
                  stage={stage}
                  isFirst={index === 0}
                  isFirstMovable={position === 0}
                  isLastMovable={position === ids.length - 1}
                  reorderDisabled={reorderDisabled}
                  onEdit={onEdit}
                  onMove={onMove}
                  onRemove={onRemove}
                />
              ) : (
                <TableRow
                  key={stage.id}
                  className="h-11 border-border/60 hover:bg-muted/40"
                >
                  <TableCell className="w-10 py-0 pe-0" />
                  <StageCells
                    stage={stage}
                    isFirst={index === 0}
                    reorderDisabled={reorderDisabled}
                    isFirstMovable
                    isLastMovable
                    onEdit={onEdit}
                    onMove={onMove}
                    onRemove={onRemove}
                  />
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </SortableContext>
    </DndContext>
  );
}

type RowProps = {
  stage: PipelineStage;
  isFirst: boolean;
  isFirstMovable: boolean;
  isLastMovable: boolean;
  reorderDisabled: boolean;
  onEdit: (stage: PipelineStage) => void;
  onMove: (stage: PipelineStage, direction: -1 | 1) => void;
  onRemove: (stage: PipelineStage) => void;
};

function MovableRow(props: RowProps) {
  const { stage, reorderDisabled } = props;
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: stage.id,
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
        isDragging && "relative z-10 bg-muted shadow-md",
      )}
    >
      <TableCell className="w-10 py-0 pe-0">
        <Button
          ref={setActivatorNodeRef}
          id={stageHandleId(stage.id)}
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={`Reorder ${stage.name}`}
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
      <StageCells {...props} />
    </TableRow>
  );
}

function StageCells({
  stage,
  isFirst,
  isFirstMovable,
  isLastMovable,
  reorderDisabled,
  onEdit,
  onMove,
  onRemove,
}: RowProps) {
  const used = usedFor(stage, isFirst);
  return (
    <>
      <TableCell className="py-0">
        <div className="flex items-center">
          <StageBadge name={stage.name} type={stage.type} />
        </div>
      </TableCell>
      <TableCell className="py-0 text-right tabular-nums">
        {stage.probability}%
      </TableCell>
      <TableCell className="py-0 whitespace-nowrap text-muted-foreground">
        {used}
      </TableCell>
      <TableCell className="py-0">
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                id={stageActionsId(stage.id)}
                variant="ghost"
                size="icon-sm"
                aria-label={`Actions for ${stage.name}`}
              />
            }
          >
            <HugeiconsIcon icon={MoreHorizontalIcon} strokeWidth={2} />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-48">
            <DropdownMenuGroup>
              <DropdownMenuItem onClick={() => onEdit(stage)}>Edit</DropdownMenuItem>
              {stage.actions.move ? (
                <>
                  <DropdownMenuItem
                    disabled={reorderDisabled || isFirstMovable}
                    onClick={() => onMove(stage, -1)}
                  >
                    Move up
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    disabled={reorderDisabled || isLastMovable}
                    onClick={() => onMove(stage, 1)}
                  >
                    Move down
                  </DropdownMenuItem>
                </>
              ) : null}
            </DropdownMenuGroup>
            {stage.actions.remove ? (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuGroup>
                  <DropdownMenuItem
                    variant="destructive"
                    onClick={() => onRemove(stage)}
                  >
                    Remove
                  </DropdownMenuItem>
                </DropdownMenuGroup>
              </>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>
      </TableCell>
    </>
  );
}
