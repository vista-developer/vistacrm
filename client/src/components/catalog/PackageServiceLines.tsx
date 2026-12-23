"use client";

import { useState } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  Cancel01Icon,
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
import { CatalogPrices } from "@/components/catalog/CatalogPrices";
import { Button } from "@/components/ui/button";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/components/ui/combobox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { PACKAGE_LINE_NOTE_MAX_LENGTH } from "@/lib/constants";
import { cn } from "@/lib/utils";
import type { BillingInterval, ServiceItem } from "@/types";

/** One line of a package as the form holds it. */
export type PackageLineState = {
  serviceId: string;
  name: string;
  defaultFrequency: BillingInterval;
  archived: boolean;
  included: boolean;
  note: string;
};

function lineHandleId(serviceId: string): string {
  return `package-line-handle-${serviceId}`;
}

function lineActionsId(serviceId: string): string {
  return `package-line-actions-${serviceId}`;
}

/**
 * The services of a package, in package order: drag handle, name, an "Included" switch, a note
 * and Remove, with Move up and Move down in each row's menu as the keyboard and touch path.
 * Below the rows, "Add a service" searches the active services not yet in the package.
 * Plain rows, no boxes. A switched-off line shows as "not included" when packages are compared.
 */
export function PackageServiceLines({
  idPrefix,
  lines,
  services,
  error,
  disabled,
  onChange,
}: {
  idPrefix: string;
  lines: PackageLineState[];
  /** The catalog's active services, for the picker. */
  services: ServiceItem[] | undefined;
  error?: string;
  disabled?: boolean;
  onChange: (next: PackageLineState[]) => void;
}) {
  const [search, setSearch] = useState("");
  const [announcement, setAnnouncement] = useState("");
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const ids = lines.map((l) => l.serviceId);
  const nameOf = (id: string | number) =>
    lines.find((l) => l.serviceId === id)?.name ?? "Service";
  const positionOf = (id: string | number) => ids.indexOf(String(id)) + 1;

  const announcements: Announcements = {
    onDragStart: ({ active }) =>
      `Picked up ${nameOf(active.id)}, position ${positionOf(active.id)} of ${lines.length}.`,
    onDragOver: ({ active, over }) =>
      over
        ? `${nameOf(active.id)} is over position ${positionOf(over.id)} of ${lines.length}.`
        : undefined,
    onDragEnd: ({ active, over }) =>
      over && over.id !== active.id
        ? `${nameOf(active.id)} dropped at position ${positionOf(over.id)} of ${lines.length}.`
        : `${nameOf(active.id)} dropped. Position unchanged.`,
    onDragCancel: ({ active }) =>
      `Reordering cancelled. ${nameOf(active.id)} is back at position ${positionOf(active.id)} of ${lines.length}.`,
  };

  function moveTo(serviceId: string, to: number, focusId?: string) {
    const from = ids.indexOf(serviceId);
    if (from < 0 || to < 0 || to >= lines.length || to === from) return;
    const next = [...lines];
    next.splice(to, 0, ...next.splice(from, 1));
    onChange(next);
    setAnnouncement(`${nameOf(serviceId)} moved to position ${to + 1}`);
    if (focusId)
      window.requestAnimationFrame(() =>
        document.getElementById(focusId)?.focus(),
      );
  }

  function handleDragEnd({ active, over }: DragEndEvent) {
    if (disabled || !over || active.id === over.id) return;
    moveTo(String(active.id), ids.indexOf(String(over.id)), lineHandleId(String(active.id)));
  }

  function patchLine(serviceId: string, patch: Partial<PackageLineState>) {
    onChange(lines.map((l) => (l.serviceId === serviceId ? { ...l, ...patch } : l)));
  }

  // Active services not yet in the package, matching the search by name or code.
  const term = search.trim().toLowerCase();
  const available = (services ?? []).filter(
    (s) =>
      !ids.includes(s.id) &&
      (term === "" ||
        s.name.toLowerCase().includes(term) ||
        (s.code ?? "").toLowerCase().includes(term)),
  );
  const addId = `${idPrefix}-add-service`;

  return (
    <div className="grid gap-3">
      {lines.length > 0 ? (
        <DndContext
          id={`${idPrefix}-lines-reorder`}
          sensors={sensors}
          collisionDetection={closestCenter}
          accessibility={{
            announcements,
            screenReaderInstructions: {
              draggable:
                "To pick up a service, press space or enter. Use the up and down arrow keys to move it, space or enter to drop it, and escape to cancel.",
            },
          }}
          onDragEnd={handleDragEnd}
        >
          <SortableContext items={ids} strategy={verticalListSortingStrategy}>
            <ul className="divide-y divide-border/60" aria-label="Services in this package">
              {lines.map((line, index) => (
                <LineRow
                  key={line.serviceId}
                  line={line}
                  isFirst={index === 0}
                  isLast={index === lines.length - 1}
                  disabled={disabled}
                  onPatch={(patch) => patchLine(line.serviceId, patch)}
                  onMove={(direction) =>
                    moveTo(line.serviceId, index + direction, lineActionsId(line.serviceId))
                  }
                  onRemove={() => {
                    const next = lines.filter((l) => l.serviceId !== line.serviceId);
                    onChange(next);
                    setAnnouncement(`${line.name} removed`);
                    // The row is gone; give focus to the picker.
                    window.requestAnimationFrame(() =>
                      document.getElementById(addId)?.focus(),
                    );
                  }}
                />
              ))}
            </ul>
          </SortableContext>
        </DndContext>
      ) : (
        <p className="text-sm text-muted-foreground">
          No services yet. Add the services this package includes.
        </p>
      )}
      <p role="status" className="sr-only">
        {announcement}
      </p>

      <div className="grid gap-1.5 sm:max-w-md">
        <FieldLabel htmlFor={addId}>Add a service</FieldLabel>
        <Combobox<ServiceItem>
          items={available}
          value={null}
          inputValue={search}
          filter={null}
          disabled={disabled || services === undefined}
          itemToStringLabel={(s) => s.name}
          isItemEqualToValue={(a, b) => a.id === b.id}
          onValueChange={(next) => {
            if (!next) return;
            onChange([
              ...lines,
              {
                serviceId: next.id,
                name: next.name,
                defaultFrequency: next.defaultFrequency,
                archived: false,
                included: true,
                note: "",
              },
            ]);
            setSearch("");
            setAnnouncement(`${next.name} added`);
          }}
          onInputValueChange={(text, details) => {
            if (details.reason === "input-change") setSearch(text);
            if (details.reason === "input-clear" || details.reason === "clear-press")
              setSearch("");
          }}
        >
          <ComboboxInput
            id={addId}
            placeholder={services === undefined ? "Loading…" : "Search services"}
            disabled={disabled || services === undefined}
            aria-invalid={error ? true : undefined}
          />
          <ComboboxContent>
            <ComboboxEmpty>
              {services && services.length === 0
                ? "No services in the catalog yet."
                : "No services to add."}
            </ComboboxEmpty>
            <ComboboxList>
              {(service: ServiceItem) => (
                <ComboboxItem key={service.id} value={service}>
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate">{service.name}</span>
                    <CatalogPrices
                      prices={service.prices}
                      className="text-xs text-muted-foreground"
                    />
                  </span>
                </ComboboxItem>
              )}
            </ComboboxList>
          </ComboboxContent>
        </Combobox>
      </div>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function LineRow({
  line,
  isFirst,
  isLast,
  disabled,
  onPatch,
  onMove,
  onRemove,
}: {
  line: PackageLineState;
  isFirst: boolean;
  isLast: boolean;
  disabled?: boolean;
  onPatch: (patch: Partial<PackageLineState>) => void;
  onMove: (direction: -1 | 1) => void;
  onRemove: () => void;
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
    id: line.serviceId,
    disabled,
    animateLayoutChanges: () => false,
  });
  const switchId = `package-line-included-${line.serviceId}`;
  const noteId = `package-line-note-${line.serviceId}`;

  return (
    <li
      ref={setNodeRef}
      style={{
        transform: transform
          ? `translate3d(0, ${Math.round(transform.y)}px, 0)`
          : undefined,
        transition,
      }}
      className={cn(
        "grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1 py-2 md:grid-cols-[auto_minmax(0,14rem)_auto_minmax(0,1fr)_auto]",
        isDragging && "relative z-10 bg-muted shadow-sm",
      )}
    >
      <Button
        ref={setActivatorNodeRef}
        id={lineHandleId(line.serviceId)}
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label={`Reorder ${line.name}`}
        disabled={disabled}
        className="touch-none cursor-grab text-muted-foreground active:cursor-grabbing"
        {...attributes}
        {...listeners}
      >
        <HugeiconsIcon icon={DragDropVerticalIcon} strokeWidth={2} />
      </Button>
      <div className="min-w-0">
        <p
          title={line.name}
          className={cn(
            "truncate text-sm font-medium",
            !line.included && "text-muted-foreground",
          )}
        >
          {line.name}
          {line.archived ? (
            <span className="ms-2 text-xs font-normal text-muted-foreground">
              Archived
            </span>
          ) : null}
        </p>
        {!line.included ? (
          <p className="text-xs text-muted-foreground">Shown as not included</p>
        ) : null}
      </div>
      <div className="flex items-center gap-1 md:order-last">
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                id={lineActionsId(line.serviceId)}
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={`Actions for ${line.name}`}
                disabled={disabled}
              />
            }
          >
            <HugeiconsIcon icon={MoreHorizontalIcon} strokeWidth={2} />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem disabled={isFirst} onClick={() => onMove(-1)}>
              Move up
            </DropdownMenuItem>
            <DropdownMenuItem disabled={isLast} onClick={() => onMove(1)}>
              Move down
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={`Remove ${line.name}`}
          disabled={disabled}
          onClick={onRemove}
        >
          <HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} />
        </Button>
      </div>
      <label
        htmlFor={switchId}
        className="col-start-2 flex items-center gap-2 text-sm md:col-auto"
      >
        <Switch
          id={switchId}
          size="sm"
          checked={line.included}
          disabled={disabled}
          aria-label={`${line.name} included`}
          onCheckedChange={(included) => onPatch({ included })}
        />
        Included
      </label>
      <Input
        id={noteId}
        aria-label={`Note for ${line.name}`}
        autoComplete="off"
        maxLength={PACKAGE_LINE_NOTE_MAX_LENGTH}
        placeholder="Optional, for example 'Up to 50 invoices a month'"
        disabled={disabled}
        value={line.note}
        className="col-span-3 col-start-1 h-9 md:col-span-1 md:col-start-auto"
        onChange={(e) => onPatch({ note: e.target.value })}
      />
    </li>
  );
}
