"use client";

import { useRef, useState, type KeyboardEvent, type Ref } from "react";
import { addMonths, endOfMonth, format, isValid, startOfMonth } from "date-fns";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  ArrowLeft01Icon,
  ArrowRight01Icon,
  Calendar03Icon,
} from "@hugeicons/core-free-icons";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Input } from "@/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { useCompanyToday } from "@/hooks/useCompanyToday";
import { useIsMobile } from "@/hooks/use-mobile";
import { cn } from "@/lib/utils";

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];
const YEARS_PER_PAGE = 12;

/** "YYYY-MM-DD" as a local date. Never `new Date("YYYY-MM-DD")`, which is UTC and shifts the day. */
export function parseDay(value: string | undefined): Date | undefined {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value ?? "");
  if (!match) return undefined;
  const [year, month, day] = [
    Number(match[1]),
    Number(match[2]),
    Number(match[3]),
  ];
  const date = new Date(year, month - 1, day);
  return isValid(date) &&
    date.getFullYear() === year &&
    date.getMonth() === month - 1 &&
    date.getDate() === day
    ? date
    : undefined;
}

/** A local date as "YYYY-MM-DD". Never `toISOString`. */
export function formatDayValue(date: Date): string {
  return format(date, "yyyy-MM-dd");
}

function assignRef<T>(ref: Ref<T> | undefined, node: T | null) {
  if (typeof ref === "function") ref(node);
  else if (ref) (ref as { current: T | null }).current = node;
}

type View = "day" | "month" | "year";

/**
 * Date field. `value` and `onChange` use "YYYY-MM-DD" or "". From md up it is a button that looks
 * like our Input and opens a calendar with a month and a year view; below md it is the browser's
 * own date input. Pass `label` (the visible label text) so the button's name includes the chosen
 * date; the visible `<label htmlFor={id}>` still focuses it. `required` hides Clear.
 */
export function DatePicker({
  id,
  value,
  onChange,
  onBlur,
  disabled,
  invalid,
  describedBy,
  placeholder = "Choose a date",
  label,
  min,
  max,
  required,
  className,
  ref,
}: {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  disabled?: boolean;
  invalid?: boolean;
  describedBy?: string;
  placeholder?: string;
  label?: string;
  /** "YYYY-MM-DD". */
  min?: string;
  max?: string;
  /** A value is required, so there is no Clear. */
  required?: boolean;
  className?: string;
  /** The focusable element, so react-hook-form can focus it on error. */
  ref?: Ref<HTMLElement>;
}) {
  const mobile = useIsMobile();
  const today = parseDay(useCompanyToday()) ?? new Date();
  const selected = parseDay(value);
  const minDate = parseDay(min);
  const maxDate = parseDay(max);
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<View>("day");
  const [month, setMonth] = useState(() =>
    startOfMonth(selected ?? today),
  );
  const [yearStart, setYearStart] = useState(0);
  const valueId = id ? `${id}-value` : undefined;

  if (mobile) {
    return (
      <Input
        id={id}
        type="date"
        value={value}
        min={min}
        max={max}
        disabled={disabled}
        aria-invalid={invalid ? true : undefined}
        aria-describedby={describedBy}
        className={className}
        ref={(node) => assignRef(ref, node)}
        onChange={(event) => onChange(event.target.value)}
        onBlur={onBlur}
      />
    );
  }

  const text = selected ? format(selected, "d MMM yyyy") : placeholder;
  const outOfRange = (date: Date) =>
    Boolean((minDate && date < minDate) || (maxDate && date > maxDate));
  const monthOutOfRange = (first: Date) =>
    Boolean(
      (minDate && endOfMonth(first) < minDate) || (maxDate && first > maxDate),
    );

  // Closing from here does not run `handleOpenChange`, so tell the form the field was left.
  function choose(next: string) {
    onChange(next);
    setOpen(false);
    onBlur?.();
  }

  function handleOpenChange(next: boolean) {
    setOpen(next);
    if (next) {
      const base = startOfMonth(selected ?? today);
      setMonth(base);
      setView("day");
      setYearStart(
        Math.floor(base.getFullYear() / YEARS_PER_PAGE) * YEARS_PER_PAGE,
      );
    } else {
      onBlur?.();
    }
  }

  function step(direction: 1 | -1) {
    if (view === "day") setMonth(addMonths(month, direction));
    else if (view === "month")
      setMonth(new Date(month.getFullYear() + direction, month.getMonth(), 1));
    else setYearStart(yearStart + direction * YEARS_PER_PAGE);
  }

  const title =
    view === "day"
      ? format(month, "MMMM yyyy")
      : view === "month"
        ? String(month.getFullYear())
        : `${yearStart} to ${yearStart + YEARS_PER_PAGE - 1}`;
  const unit =
    view === "day"
      ? "month"
      : view === "month"
        ? "year"
        : `${YEARS_PER_PAGE} years`;

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger
        render={
          <button
            id={id}
            type="button"
            ref={(node) => assignRef(ref, node)}
            disabled={disabled}
            data-invalid={invalid ? true : undefined}
            aria-label={label ? `${label}, ${text}` : undefined}
            aria-describedby={
              [describedBy, label ? undefined : valueId]
                .filter(Boolean)
                .join(" ") || undefined
            }
            className={cn(
              "flex h-10 w-full min-w-0 items-center justify-between gap-2 rounded-4xl border border-input bg-input/30 px-3 py-1 text-start text-base transition-colors outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 data-invalid:border-destructive data-invalid:ring-[3px] data-invalid:ring-destructive/20 md:text-sm",
              !selected && "text-muted-foreground",
              className,
            )}
          />
        }
      >
        <span id={valueId} className="min-w-0 truncate">
          {text}
        </span>
        <HugeiconsIcon
          icon={Calendar03Icon}
          strokeWidth={2}
          aria-hidden
          className="size-4 shrink-0 text-muted-foreground"
        />
      </PopoverTrigger>
      <PopoverContent align="start" className="w-auto gap-0 p-0">
        <div className="flex items-center gap-1 p-3 pb-0">
          {view === "year" ? (
            <p className="min-w-0 flex-1 px-2 text-sm font-medium">{title}</p>
          ) : (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="min-w-0 flex-1 justify-start font-medium"
              aria-label={`${title}. Choose ${view === "day" ? "month" : "year"}`}
              onClick={() => {
                setYearStart(
                  Math.floor(month.getFullYear() / YEARS_PER_PAGE) *
                    YEARS_PER_PAGE,
                );
                setView(view === "day" ? "month" : "year");
              }}
            >
              {title}
            </Button>
          )}
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={`Previous ${unit}`}
            onClick={() => step(-1)}
          >
            <HugeiconsIcon icon={ArrowLeft01Icon} strokeWidth={2} />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={`Next ${unit}`}
            onClick={() => step(1)}
          >
            <HugeiconsIcon icon={ArrowRight01Icon} strokeWidth={2} />
          </Button>
        </div>
        {view === "day" && (
          <Calendar
            mode="single"
            required
            autoFocus
            weekStartsOn={1}
            selected={selected}
            today={today}
            onSelect={(date) => date && choose(formatDayValue(date))}
            month={month}
            onMonthChange={(next) => setMonth(startOfMonth(next))}
            disabled={[
              ...(minDate ? [{ before: minDate }] : []),
              ...(maxDate ? [{ after: maxDate }] : []),
            ]}
            classNames={{ nav: "hidden", month_caption: "hidden" }}
          />
        )}
        {view === "month" && (
          <Grid
            ariaLabel={`Months of ${month.getFullYear()}`}
            items={MONTHS.map((name, index) => ({
              key: name,
              label: name,
              current: month.getMonth() === index,
              disabled: monthOutOfRange(
                new Date(month.getFullYear(), index, 1),
              ),
              onPick: () => {
                setMonth(new Date(month.getFullYear(), index, 1));
                setView("day");
              },
            }))}
          />
        )}
        {view === "year" && (
          <Grid
            ariaLabel="Years"
            items={Array.from({ length: YEARS_PER_PAGE }, (_, i) => {
              const year = yearStart + i;
              return {
                key: String(year),
                label: String(year),
                current: month.getFullYear() === year,
                disabled:
                  (minDate !== undefined && year < minDate.getFullYear()) ||
                  (maxDate !== undefined && year > maxDate.getFullYear()),
                onPick: () => {
                  setMonth(new Date(year, month.getMonth(), 1));
                  setView("month");
                },
              };
            })}
          />
        )}
        <div className="flex items-center justify-between gap-2 p-3 pt-0">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={outOfRange(today)}
            onClick={() => choose(formatDayValue(today))}
          >
            Today
          </Button>
          {selected && !required && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => choose("")}
            >
              Clear
            </Button>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

type GridItem = {
  key: string;
  label: string;
  current: boolean;
  disabled: boolean;
  onPick: () => void;
};

/** Month and year choices: three columns, arrow keys move between them, Tab leaves the grid. */
function Grid({ items, ariaLabel }: { items: GridItem[]; ariaLabel: string }) {
  const root = useRef<HTMLDivElement>(null);
  const first = items.findIndex((item) => item.current && !item.disabled);
  const start = first >= 0 ? first : items.findIndex((item) => !item.disabled);

  function move(event: KeyboardEvent<HTMLDivElement>) {
    const delta =
      event.key === "ArrowRight"
        ? 1
        : event.key === "ArrowLeft"
          ? -1
          : event.key === "ArrowDown"
            ? 3
            : event.key === "ArrowUp"
              ? -3
              : 0;
    if (!delta) return;
    const buttons = Array.from(
      root.current?.querySelectorAll<HTMLButtonElement>("button") ?? [],
    );
    const at = buttons.indexOf(event.target as HTMLButtonElement);
    const next = buttons[at + delta];
    if (at < 0 || !next) return;
    event.preventDefault();
    if (!next.disabled) next.focus();
  }

  return (
    <div
      ref={root}
      role="group"
      aria-label={ariaLabel}
      onKeyDown={move}
      className="grid w-62 grid-cols-3 gap-2 p-3"
    >
      {items.map((item, index) => (
        <Button
          key={item.key}
          type="button"
          size="sm"
          variant={item.current ? "default" : "ghost"}
          aria-pressed={item.current}
          disabled={item.disabled}
          // The chosen item (or the first free one) takes focus when the view opens.
          autoFocus={index === start}
          tabIndex={index === start ? 0 : -1}
          onClick={item.onPick}
        >
          {item.label}
        </Button>
      ))}
    </div>
  );
}
