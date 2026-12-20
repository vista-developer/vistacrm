"use client";

import { useState } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { Add01Icon } from "@hugeicons/core-free-icons";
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
  arrayMove,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { TemplateSectionRow } from "@/components/settings/quotation-templates/TemplateSectionRow";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { TEMPLATE_CUSTOM_SECTIONS_MAX } from "@/lib/constants";
import {
  SECTION_LABEL,
  canAddCustomSection,
  newCustomSection,
  type SectionDraft,
  type SectionErrors,
} from "@/lib/quotation-templates";

/**
 * The ordered sections of a template. Drag a handle (pointer or keyboard: space or Enter to pick
 * up, arrows to move) or use Move up and Move down in a row's menu. The Cover stays first. A row
 * with a problem opens by itself so the message is in view. Custom sections can be added (up to
 * 8) and removed after a confirmation.
 */
export function TemplateSectionList({
  sections,
  errors,
  disabled,
  onChange,
}: {
  sections: SectionDraft[];
  errors: Record<string, SectionErrors>;
  disabled?: boolean;
  onChange: (next: SectionDraft[]) => void;
}) {
  const [opened, setOpened] = useState<Record<string, boolean>>({});
  const [removing, setRemoving] = useState<SectionDraft | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  // The Cover, when there is one, is always first and never moves.
  const firstMovable = sections[0]?.kind === "COVER" ? 1 : 0;
  const movable = sections.slice(firstMovable);
  const ids = movable.map((s) => s.id);

  const nameOf = (id: string | number) => {
    const section = sections.find((s) => s.id === id);
    return section
      ? `${SECTION_LABEL[section.kind]}${section.title ? `: ${section.title}` : ""}`
      : "Section";
  };
  const positionOf = (id: string | number) =>
    sections.findIndex((s) => s.id === id) + 1;
  const total = sections.length;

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
    if (disabled || !over || active.id === over.id) return;
    const from = sections.findIndex((s) => s.id === active.id);
    const to = sections.findIndex((s) => s.id === over.id);
    if (from < firstMovable || to < firstMovable) return;
    onChange(arrayMove(sections, from, to));
  }

  function move(id: string, direction: -1 | 1) {
    const from = sections.findIndex((s) => s.id === id);
    const to = from + direction;
    if (from < firstMovable || to < firstMovable || to >= sections.length) return;
    onChange(arrayMove(sections, from, to));
    setAnnouncement(
      `${nameOf(id)} moved to position ${to + 1} of ${sections.length}`,
    );
  }

  function patch(id: string, change: Partial<SectionDraft>) {
    onChange(sections.map((s) => (s.id === id ? { ...s, ...change } : s)));
  }

  function add() {
    if (!canAddCustomSection(sections)) return;
    const section = newCustomSection();
    onChange([...sections, section]);
    setOpened((prev) => ({ ...prev, [section.id]: true }));
    setAnnouncement("Custom section added at the end");
  }

  function confirmRemove() {
    if (!removing) return;
    onChange(sections.filter((s) => s.id !== removing.id));
    setAnnouncement("Section removed");
    setRemoving(null);
  }

  const rowProps = (section: SectionDraft, index: number) => ({
    section,
    index,
    count: sections.length,
    errors: errors[section.id],
    open: opened[section.id] ?? Boolean(errors[section.id]),
    onOpenChange: (open: boolean) =>
      setOpened((prev) => ({ ...prev, [section.id]: open })),
    disabled,
    canMoveUp: index > firstMovable,
    canMoveDown: index < sections.length - 1,
    onChange: (change: Partial<SectionDraft>) => patch(section.id, change),
    onMove: (direction: -1 | 1) => move(section.id, direction),
    onRemove: () => setRemoving(section),
  });

  const customFull = !canAddCustomSection(sections);

  return (
    <div className="grid gap-3">
      <p role="status" className="sr-only">
        {announcement}
      </p>
      <DndContext
        id="template-sections-reorder"
        sensors={sensors}
        collisionDetection={closestCenter}
        accessibility={{
          announcements,
          screenReaderInstructions: {
            draggable:
              "To pick up a section, press space or enter. Use the up and down arrow keys to move it, space or enter to drop it, and escape to cancel.",
          },
        }}
        onDragEnd={handleDragEnd}
      >
        <ol aria-label="Template sections" className="grid gap-2">
          {firstMovable === 1 ? (
            <TemplateSectionRow {...rowProps(sections[0], 0)} />
          ) : null}
          <SortableContext items={ids} strategy={verticalListSortingStrategy}>
            {movable.map((section, i) => (
              <TemplateSectionRow
                key={section.id}
                {...rowProps(section, i + firstMovable)}
              />
            ))}
          </SortableContext>
        </ol>
      </DndContext>
      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled || customFull}
          onClick={add}
        >
          <HugeiconsIcon icon={Add01Icon} strokeWidth={2} data-icon="inline-start" />
          Add section
        </Button>
        <p className="text-xs text-muted-foreground">
          Adds a custom text section at the end. Up to{" "}
          {TEMPLATE_CUSTOM_SECTIONS_MAX} custom sections.
        </p>
      </div>

      <AlertDialog
        open={removing !== null}
        onOpenChange={(next) => {
          if (!next) setRemoving(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove this section?</AlertDialogTitle>
            <AlertDialogDescription>
              {removing ? `“${nameOf(removing.id)}” and its text are removed from this template when you save.` : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <Button type="button" variant="destructive" onClick={confirmRemove}>
              Remove section
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
