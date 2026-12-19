"use client";

import { useId, useState, type ReactNode } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  Cancel01Icon,
  DragDropVerticalIcon,
  MoreHorizontalIcon,
  Tick02Icon,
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
import { VatModeField } from "@/components/catalog/VatModeField";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from "@/components/ui/input-group";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { useIsMobile } from "@/hooks/use-mobile";
import {
  QUOTATION_ITEM_DESCRIPTION_MAX_LENGTH,
  QUOTATION_ITEM_NAME_MAX_LENGTH,
} from "@/lib/constants";
import type { LineDraft, LineErrors } from "@/lib/quotation-draft";
import { formatMoneyExact } from "@/lib/money";
import { cn } from "@/lib/utils";
import type { QuotationLineTotals } from "@/types";

const HEAD = "h-10 text-xs font-medium text-muted-foreground";

type RowProps = {
  line: LineDraft;
  index: number;
  count: number;
  errors: LineErrors;
  currency: string;
  totals: QuotationLineTotals | undefined;
  /** The figures are being worked out. */
  pending: boolean;
  disabled: boolean;
  uid: string;
  onChange: (key: string, patch: Partial<LineDraft>) => void;
  onRemove: (key: string) => void;
  onMove: (key: string, direction: -1 | 1) => void;
};

/**
 * The lines of a quotation draft. From `md` up it is a table (drag handle, item, quantity, unit
 * price, VAT option, discount, total, menu); below `md` each line is a stacked block with labels.
 * Dragging has a keyboard path (space or Enter to pick up, arrows to move) and Move up and Move
 * down in every row menu. The figures in the Total column are the server's.
 */
export function LineItemsTable({
  lines,
  errors,
  currency,
  totalsFor,
  pending,
  disabled,
  onChange,
  onRemove,
  onMove,
  onReorder,
}: {
  lines: LineDraft[];
  errors: Record<string, LineErrors>;
  currency: string;
  totalsFor: (key: string) => QuotationLineTotals | undefined;
  pending: boolean;
  disabled: boolean;
  onChange: (key: string, patch: Partial<LineDraft>) => void;
  onRemove: (key: string) => void;
  onMove: (key: string, direction: -1 | 1) => void;
  onReorder: (key: string, toIndex: number) => void;
}) {
  const uid = useId();
  const stacked = useIsMobile();
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  const keys = lines.map((l) => l.key);
  const nameOf = (id: string | number) => {
    const line = lines.find((l) => l.key === id);
    return line?.name.trim() || "Line";
  };
  const positionOf = (id: string | number) => keys.indexOf(String(id)) + 1;
  const total = lines.length;

  // Screen reader announcements use the line name and position, never the key.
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
    const toIndex = keys.indexOf(String(over.id));
    if (toIndex >= 0) onReorder(String(active.id), toIndex);
  }

  const rows = lines.map((line, index) => (
    <LineRow
      key={line.key}
      line={line}
      index={index}
      count={lines.length}
      errors={errors[line.key] ?? {}}
      currency={currency}
      totals={totalsFor(line.key)}
      pending={pending}
      disabled={disabled}
      uid={uid}
      stacked={stacked}
      onChange={onChange}
      onRemove={onRemove}
      onMove={onMove}
    />
  ));

  return (
    <DndContext
      id="quotation-lines-reorder"
      sensors={sensors}
      collisionDetection={closestCenter}
      accessibility={{
        announcements,
        screenReaderInstructions: {
          draggable:
            "To pick up a line, press space or enter. Use the up and down arrow keys to move it, space or enter to drop it, and escape to cancel.",
        },
      }}
      onDragEnd={handleDragEnd}
    >
      <SortableContext items={keys} strategy={verticalListSortingStrategy}>
        {stacked ? (
          <ul aria-label="Quotation lines" className="grid gap-3">
            {rows}
          </ul>
        ) : (
          <Table aria-label="Quotation lines">
            <TableHeader>
              <TableRow className="border-border/60 hover:bg-transparent">
                <TableHead className={cn(HEAD, "w-10")}>
                  <span className="sr-only">Reorder</span>
                </TableHead>
                <TableHead className={HEAD}>Item</TableHead>
                <TableHead className={cn(HEAD, "w-24")}>Qty</TableHead>
                <TableHead className={cn(HEAD, "w-44")}>Unit price</TableHead>
                <TableHead className={cn(HEAD, "w-40")}>VAT</TableHead>
                <TableHead className={cn(HEAD, "w-36")}>Discount</TableHead>
                <TableHead className={cn(HEAD, "w-44 text-end")}>
                  Total
                </TableHead>
                <TableHead className={cn(HEAD, "w-12")}>
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>{rows}</TableBody>
          </Table>
        )}
      </SortableContext>
    </DndContext>
  );
}

function fieldError(
  uid: string,
  line: LineDraft,
  field: keyof LineErrors,
  errors: LineErrors,
): ReactNode {
  return errors[field] ? (
    <p
      id={`${uid}-${line.key}-${field}-error`}
      role="alert"
      className="text-xs text-destructive"
    >
      {errors[field]}
    </p>
  ) : null;
}

function invalid(
  uid: string,
  line: LineDraft,
  field: keyof LineErrors,
  errors: LineErrors,
) {
  return errors[field]
    ? {
        "aria-invalid": true as const,
        "aria-describedby": `${uid}-${line.key}-${field}-error`,
      }
    : {};
}

function LineRow({
  stacked,
  ...props
}: RowProps & { stacked: boolean }) {
  const {
    line,
    index,
    count,
    errors,
    currency,
    totals,
    pending,
    disabled,
    uid,
    onChange,
    onRemove,
    onMove,
  } = props;
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: line.key,
    disabled,
    // Rows slide aside during a drag; nothing animates after the drop.
    animateLayoutChanges: () => false,
  });
  const [descriptionOpen, setDescriptionOpen] = useState(
    line.description !== "",
  );
  const label = line.name.trim() || `line ${index + 1}`;
  const style = {
    transform: transform
      ? `translate3d(0, ${Math.round(transform.y)}px, 0)`
      : undefined,
    transition,
  };

  const handle = (
    <Button
      ref={setActivatorNodeRef}
      type="button"
      variant="ghost"
      size="icon-sm"
      aria-label={`Reorder ${label}`}
      disabled={disabled}
      className={cn(
        "touch-none text-muted-foreground",
        disabled ? "cursor-not-allowed" : "cursor-grab active:cursor-grabbing",
      )}
      {...attributes}
      {...listeners}
    >
      <HugeiconsIcon icon={DragDropVerticalIcon} strokeWidth={2} />
    </Button>
  );

  const menu = (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={`Actions for ${label}`}
            disabled={disabled}
          />
        }
      >
        <HugeiconsIcon icon={MoreHorizontalIcon} strokeWidth={2} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        <DropdownMenuGroup>
          <DropdownMenuItem
            disabled={index === 0}
            onClick={() => onMove(line.key, -1)}
          >
            Move up
          </DropdownMenuItem>
          <DropdownMenuItem
            disabled={index === count - 1}
            onClick={() => onMove(line.key, 1)}
          >
            Move down
          </DropdownMenuItem>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuItem
            variant="destructive"
            disabled={count <= 1}
            onClick={() => onRemove(line.key)}
          >
            Remove
          </DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  const item = (
    <div className="grid min-w-0 gap-1.5">
      {line.kind === "CUSTOM" ? (
        <>
          <Input
            id={`${uid}-${line.key}-name`}
            aria-label={`Name of ${label}`}
            placeholder="Name of the item"
            value={line.name}
            maxLength={QUOTATION_ITEM_NAME_MAX_LENGTH}
            disabled={disabled}
            {...invalid(uid, line, "name", errors)}
            onChange={(e) => onChange(line.key, { name: e.target.value })}
          />
          {fieldError(uid, line, "name", errors)}
        </>
      ) : (
        <p className="min-w-0 text-sm font-medium break-words">
          {line.name}
          <span className="ms-2 text-xs font-normal text-muted-foreground">
            {line.kind === "PACKAGE" ? "Package" : "Service"}
            {line.catalogArchived ? " (archived)" : ""}
          </span>
        </p>
      )}
      {line.includes && line.includes.length > 0 ? (
        <ul
          aria-label={`Included in ${line.name}`}
          className="grid gap-0.5 text-xs text-muted-foreground"
        >
          {line.includes.map((entry, i) => (
            <li key={i} className="flex items-start gap-1.5">
              <HugeiconsIcon
                icon={entry.included ? Tick02Icon : Cancel01Icon}
                strokeWidth={2}
                aria-hidden
                className="mt-0.5 size-3 shrink-0"
              />
              <span>
                <span className="sr-only">
                  {entry.included ? "Included: " : "Not included: "}
                </span>
                {entry.name}
                {entry.note ? ` (${entry.note})` : ""}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      {descriptionOpen ? (
        <>
          <Label
            htmlFor={`${uid}-${line.key}-description`}
            className="sr-only"
          >
            Description of {label}
          </Label>
          <Textarea
            id={`${uid}-${line.key}-description`}
            rows={2}
            placeholder="Description"
            value={line.description}
            maxLength={QUOTATION_ITEM_DESCRIPTION_MAX_LENGTH}
            disabled={disabled}
            className="min-h-0"
            {...invalid(uid, line, "description", errors)}
            onChange={(e) =>
              onChange(line.key, { description: e.target.value })
            }
          />
          {fieldError(uid, line, "description", errors)}
        </>
      ) : (
        <Button
          type="button"
          variant="link"
          size="xs"
          disabled={disabled}
          className="h-auto w-fit p-0 text-xs"
          onClick={() => setDescriptionOpen(true)}
        >
          Add description
        </Button>
      )}
    </div>
  );

  const quantity = (
    <div className="grid gap-1">
      <Input
        id={`${uid}-${line.key}-quantity`}
        inputMode="decimal"
        aria-label={`Quantity for ${label}`}
        value={line.quantity}
        disabled={disabled}
        className="w-20 tabular-nums"
        {...invalid(uid, line, "quantity", errors)}
        onChange={(e) => onChange(line.key, { quantity: e.target.value })}
      />
      {fieldError(uid, line, "quantity", errors)}
    </div>
  );

  const moneyField = (
    field: "unitPrice" | "discount",
    ariaLabel: string,
    placeholder?: string,
  ) => (
    <div className="grid gap-1">
      <InputGroup>
        <InputGroupAddon>
          <InputGroupText>{currency}</InputGroupText>
        </InputGroupAddon>
        <InputGroupInput
          id={`${uid}-${line.key}-${field}`}
          inputMode="decimal"
          aria-label={ariaLabel}
          placeholder={placeholder}
          value={line[field]}
          disabled={disabled}
          className="text-end tabular-nums"
          {...invalid(uid, line, field, errors)}
          onChange={(e) => onChange(line.key, { [field]: e.target.value })}
        />
      </InputGroup>
      {fieldError(uid, line, field, errors)}
      {field === "unitPrice" && line.priceHint && line.unitPrice === "" ? (
        <p className="text-xs text-muted-foreground">{line.priceHint}</p>
      ) : null}
    </div>
  );

  const vat = (
    <VatModeField
      compact
      id={`${uid}-${line.key}-vat`}
      label={label}
      value={line.vatMode}
      disabled={disabled}
      onChange={(vatMode) => onChange(line.key, { vatMode })}
    />
  );

  const total = (
    <div
      className={cn(
        "grid justify-items-end gap-0.5 text-end",
        pending && "opacity-60",
      )}
    >
      {totals ? (
        <>
          <span className="text-sm font-medium tabular-nums">
            {formatMoneyExact(totals.total, currency)}
          </span>
          <span className="text-xs whitespace-nowrap text-muted-foreground tabular-nums">
            Net {formatMoneyExact(totals.net, currency)} · VAT{" "}
            {formatMoneyExact(totals.vat, currency)}
          </span>
        </>
      ) : (
        <span className="text-sm text-muted-foreground">
          <span aria-hidden="true">–</span>
          <span className="sr-only">Not worked out yet</span>
        </span>
      )}
    </div>
  );

  if (stacked) {
    return (
      <li
        ref={setNodeRef}
        style={style}
        className={cn(
          "grid gap-3 rounded-xl border border-border bg-card p-3",
          isDragging && "relative z-10 bg-muted shadow-md",
        )}
      >
        <div className="flex items-start gap-1">
          {handle}
          <div className="min-w-0 flex-1 pt-1">{item}</div>
          {menu}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="grid content-start gap-1.5">
            <Label htmlFor={`${uid}-${line.key}-quantity`}>Quantity</Label>
            {quantity}
          </div>
          <div className="grid content-start gap-1.5">
            <Label htmlFor={`${uid}-${line.key}-unitPrice`}>Unit price</Label>
            {moneyField("unitPrice", `Unit price for ${label}`)}
          </div>
          <div className="grid content-start gap-1.5">
            <Label htmlFor={`${uid}-${line.key}-vat`}>VAT</Label>
            {vat}
          </div>
          <div className="grid content-start gap-1.5">
            <Label htmlFor={`${uid}-${line.key}-discount`}>Discount</Label>
            {moneyField("discount", `Discount for ${label}`, "0")}
          </div>
        </div>
        <div className="flex items-start justify-between gap-3 border-t border-border/60 pt-3">
          <span className="text-sm text-muted-foreground">Total</span>
          {total}
        </div>
      </li>
    );
  }

  return (
    <TableRow
      ref={setNodeRef}
      style={style}
      className={cn(
        "border-border/60 align-top hover:bg-muted/40",
        isDragging && "relative z-10 bg-muted shadow-md",
      )}
    >
      <TableCell className="w-10 py-2.5 pe-0">{handle}</TableCell>
      <TableCell className="py-3 whitespace-normal">{item}</TableCell>
      <TableCell className="py-2.5">{quantity}</TableCell>
      <TableCell className="py-2.5">
        {moneyField("unitPrice", `Unit price for ${label}`)}
      </TableCell>
      <TableCell className="py-2.5">{vat}</TableCell>
      <TableCell className="py-2.5">
        {moneyField("discount", `Discount for ${label}`, "0")}
      </TableCell>
      <TableCell className="py-3">{total}</TableCell>
      <TableCell className="py-2.5">{menu}</TableCell>
    </TableRow>
  );
}
