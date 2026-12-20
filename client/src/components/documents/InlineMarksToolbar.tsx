"use client";

import type { RefObject } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  ArrowDown01Icon,
  HighlighterIcon,
  TextBoldIcon,
} from "@hugeicons/core-free-icons";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  PLACEHOLDERS,
  insertPlaceholder,
  wrapSelection,
  type Wrapped,
} from "@/lib/document-blocks";

type TextTarget = HTMLInputElement | HTMLTextAreaElement;

/**
 * **B** and **Highlight** buttons that wrap the selected text in the `**` and `==` marks, and an
 * Insert menu of {placeholders}. It edits the text of the field `target` points at and reports the
 * new value through `onChange`; the field keeps the selection afterwards. Plain text only.
 */
export function InlineMarksToolbar({
  target,
  value,
  onChange,
  disabled,
  label,
}: {
  target: RefObject<TextTarget | null>;
  value: string;
  onChange: (next: string) => void;
  disabled?: boolean;
  /** Names the field for assistive technology ("Paragraph"). */
  label: string;
}) {
  function apply(edit: (start: number, end: number) => Wrapped) {
    const field = target.current;
    if (!field) return;
    const start = field.selectionStart ?? value.length;
    const end = field.selectionEnd ?? value.length;
    const next = edit(start, end);
    onChange(next.value);
    requestAnimationFrame(() => {
      field.focus();
      field.setSelectionRange(next.start, next.end);
    });
  }

  return (
    <div
      role="group"
      aria-label={`Formatting for ${label}`}
      className="flex flex-wrap items-center gap-1"
    >
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label={`Bold the selected text in ${label}`}
        title="Bold"
        disabled={disabled}
        onClick={() => apply((s, e) => wrapSelection(value, s, e, "**"))}
      >
        <HugeiconsIcon icon={TextBoldIcon} strokeWidth={2} />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label={`Highlight the selected text in ${label}`}
        title="Highlight"
        disabled={disabled}
        onClick={() => apply((s, e) => wrapSelection(value, s, e, "=="))}
      >
        <HugeiconsIcon icon={HighlighterIcon} strokeWidth={2} />
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={disabled}
              aria-label={`Insert a placeholder in ${label}`}
            />
          }
        >
          Insert
          <HugeiconsIcon
            icon={ArrowDown01Icon}
            strokeWidth={2}
            data-icon="inline-end"
          />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-56">
          <DropdownMenuGroup>
            {PLACEHOLDERS.map((placeholder) => (
              <DropdownMenuItem
                key={placeholder.name}
                onClick={() =>
                  apply((s, e) =>
                    insertPlaceholder(value, s, e, placeholder.name),
                  )
                }
              >
                <span className="flex flex-col">
                  {placeholder.label}
                  <span className="text-xs text-muted-foreground">
                    {`{${placeholder.name}}`}
                  </span>
                </span>
              </DropdownMenuItem>
            ))}
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
