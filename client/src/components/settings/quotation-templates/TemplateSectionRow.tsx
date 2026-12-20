"use client";

import { useId } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  ArrowDown01Icon,
  DragDropVerticalIcon,
  MoreHorizontalIcon,
} from "@hugeicons/core-free-icons";
import { useSortable } from "@dnd-kit/sortable";
import { RichBlocksEditor } from "@/components/documents/RichBlocksEditor";
import { PackageSectionFields } from "@/components/settings/quotation-templates/PackageSectionFields";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { TEMPLATE_SECTION_TITLE_MAX_LENGTH } from "@/lib/constants";
import {
  SECTION_DEFAULT_TITLE,
  SECTION_LABEL,
  sectionBlocksMax,
  type SectionDraft,
  type SectionErrors,
} from "@/lib/quotation-templates";
import { cn } from "@/lib/utils";

/**
 * One section of a template: drag handle, kind, title, On and New page switches, and a collapsible
 * with the section's blocks (and packages, for Packages and plans). The Cover has no handle (it
 * stays first, and has no text) and Costing and structure cannot be switched off. Every way to
 * move a section has a menu alternative (Move up, Move down).
 */
export function TemplateSectionRow({
  section,
  index,
  count,
  errors,
  open,
  onOpenChange,
  disabled,
  canMoveUp,
  canMoveDown,
  onChange,
  onMove,
  onRemove,
}: {
  section: SectionDraft;
  index: number;
  count: number;
  errors: SectionErrors | undefined;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  disabled?: boolean;
  canMoveUp: boolean;
  canMoveDown: boolean;
  onChange: (patch: Partial<SectionDraft>) => void;
  onMove: (direction: -1 | 1) => void;
  onRemove: () => void;
}) {
  const uid = useId();
  const isCover = section.kind === "COVER";
  const isPricing = section.kind === "PRICING";
  const kindLabel = SECTION_LABEL[section.kind];
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: section.id,
    disabled: isCover || disabled,
    // Rows slide aside during a drag; nothing animates after the drop.
    animateLayoutChanges: () => false,
  });
  const style = {
    transform: transform
      ? `translate3d(0, ${Math.round(transform.y)}px, 0)`
      : undefined,
    transition,
  };
  const noHeading = section.title === "";
  const defaultTitle = SECTION_DEFAULT_TITLE[section.kind];
  const hasText = !isCover;
  const blockErrors = errors?.blocks ?? {};
  const problem =
    errors !== undefined &&
    (errors.title || errors.packages || Object.keys(blockErrors).length > 0);

  return (
    <li
      ref={setNodeRef}
      style={style}
      className={cn(
        "rounded-md border bg-card",
        isDragging && "z-10 shadow-md",
      )}
    >
      <Collapsible open={open} onOpenChange={onOpenChange}>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 p-3">
          {isCover ? (
            <span className="size-8 shrink-0" aria-hidden="true" />
          ) : (
            <Button
              type="button"
              ref={setActivatorNodeRef}
              variant="ghost"
              size="icon-sm"
              className="shrink-0 cursor-grab touch-none"
              disabled={disabled}
              aria-label={`Reorder ${kindLabel}${section.title ? `: ${section.title}` : ""}`}
              {...attributes}
              {...listeners}
            >
              <HugeiconsIcon icon={DragDropVerticalIcon} strokeWidth={2} />
            </Button>
          )}

          <div className="grid min-w-48 flex-1 gap-1">
            {isCover ? (
              <p className="text-sm font-medium">
                Cover{" "}
                <span className="font-normal text-muted-foreground">
                  The first page. It stays first.
                </span>
              </p>
            ) : (
              <>
                <Label htmlFor={`${uid}-title`} className="text-xs text-muted-foreground">
                  {kindLabel} title
                  {problem ? " (needs attention)" : ""}
                </Label>
                <Input
                  id={`${uid}-title`}
                  value={noHeading ? "" : (section.title ?? "")}
                  placeholder={defaultTitle || "Section title"}
                  maxLength={TEMPLATE_SECTION_TITLE_MAX_LENGTH}
                  disabled={disabled || noHeading}
                  aria-invalid={errors?.title ? true : undefined}
                  aria-describedby={errors?.title ? `${uid}-title-error` : undefined}
                  onChange={(e) =>
                    onChange({ title: e.target.value === "" ? null : e.target.value })
                  }
                />
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <div className="flex items-center gap-2">
              <Switch
                id={`${uid}-on`}
                size="sm"
                checked={section.enabled}
                disabled={disabled || isPricing}
                aria-describedby={isPricing ? `${uid}-pricing-note` : undefined}
                onCheckedChange={(enabled) => onChange({ enabled })}
              />
              <Label htmlFor={`${uid}-on`}>On</Label>
            </div>
            {isCover ? null : (
              <div className="flex items-center gap-2">
                <Switch
                  id={`${uid}-newpage`}
                  size="sm"
                  checked={section.newPage}
                  disabled={disabled}
                  onCheckedChange={(newPage) => onChange({ newPage })}
                />
                <Label htmlFor={`${uid}-newpage`}>New page</Label>
              </div>
            )}
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    disabled={disabled}
                    aria-label={`Actions for ${kindLabel}${section.title ? `: ${section.title}` : ""}, section ${index + 1} of ${count}`}
                  />
                }
              >
                <HugeiconsIcon icon={MoreHorizontalIcon} strokeWidth={2} />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-44">
                <DropdownMenuGroup>
                  <DropdownMenuItem disabled={!canMoveUp} onClick={() => onMove(-1)}>
                    Move up
                  </DropdownMenuItem>
                  <DropdownMenuItem disabled={!canMoveDown} onClick={() => onMove(1)}>
                    Move down
                  </DropdownMenuItem>
                </DropdownMenuGroup>
                {section.kind === "CUSTOM" ? (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuGroup>
                      <DropdownMenuItem variant="destructive" onClick={onRemove}>
                        Remove section
                      </DropdownMenuItem>
                    </DropdownMenuGroup>
                  </>
                ) : null}
              </DropdownMenuContent>
            </DropdownMenu>
            {hasText ? (
              <CollapsibleTrigger
                render={
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    aria-label={`${open ? "Hide" : "Edit"} the content of ${kindLabel}`}
                  />
                }
              >
                {open ? "Hide" : "Edit"}
                <HugeiconsIcon
                  icon={ArrowDown01Icon}
                  strokeWidth={2}
                  data-icon="inline-end"
                  className={cn(open && "rotate-180")}
                />
              </CollapsibleTrigger>
            ) : null}
          </div>
        </div>

        {isPricing ? (
          <p id={`${uid}-pricing-note`} className="px-3 pb-3 text-xs text-muted-foreground">
            Every quotation shows its prices, so this section is always on.
          </p>
        ) : null}
        {errors?.title ? (
          <p
            id={`${uid}-title-error`}
            role="alert"
            className="px-3 pb-3 text-sm text-destructive"
          >
            {errors.title}
          </p>
        ) : null}

        {hasText ? (
          <CollapsibleContent>
            <div className="grid gap-4 border-t p-3">
              <div className="flex items-center gap-2">
                <Checkbox
                  id={`${uid}-noheading`}
                  checked={noHeading}
                  disabled={disabled}
                  onCheckedChange={(checked) =>
                    onChange({ title: checked ? "" : null })
                  }
                />
                <Label htmlFor={`${uid}-noheading`}>No heading</Label>
                <span className="text-xs text-muted-foreground">
                  Prints the content without a title
                  {defaultTitle ? `, instead of “${defaultTitle}”` : ""}.
                </span>
              </div>
              {section.kind === "PACKAGES" ? (
                <PackageSectionFields
                  packageIds={section.packageIds}
                  onChange={(packageIds) => onChange({ packageIds })}
                  error={errors?.packages}
                  disabled={disabled}
                />
              ) : null}
              {blockErrors.limit ? (
                <p role="alert" className="text-sm text-destructive">
                  {blockErrors.limit}
                </p>
              ) : null}
              <RichBlocksEditor
                label={`${kindLabel} content`}
                value={section.blocks}
                maxBlocks={sectionBlocksMax(section.kind)}
                errors={blockErrors}
                disabled={disabled}
                onChange={(blocks) => onChange({ blocks })}
              />
            </div>
          </CollapsibleContent>
        ) : null}
      </Collapsible>
    </li>
  );
}
