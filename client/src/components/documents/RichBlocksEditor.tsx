"use client";

import { useId } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  Add01Icon,
  Cancel01Icon,
  MoreHorizontalIcon,
} from "@hugeicons/core-free-icons";
import { MarkedTextField } from "@/components/documents/MarkedTextField";
import { OptionSelect } from "@/components/common/OptionSelect";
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
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  BLOCK_HEADING_MAX_LENGTH,
  BLOCK_LABELLED_ITEMS_MAX,
  BLOCK_LABELLED_TEXT_MAX_LENGTH,
  BLOCK_LABEL_MAX_LENGTH,
  BLOCK_PARAGRAPH_MAX_LENGTH,
  BLOCK_TABLE_CELL_MAX_LENGTH,
  BLOCK_TABLE_COLUMNS_MAX,
  BLOCK_TABLE_COLUMN_MAX_LENGTH,
  BLOCK_TABLE_ROWS_MAX,
} from "@/lib/constants";
import {
  BLOCK_LABEL,
  BLOCK_TYPES,
  emptyBlock,
  messagesForBlock,
  newBlockKey,
  type BlockDraft,
  type BlockType,
} from "@/lib/document-blocks";
import type { TemplateBlock } from "@/types";

const LEVELS = [
  { value: "1", label: "Heading 1" },
  { value: "2", label: "Heading 2" },
  { value: "3", label: "Heading 3" },
];

/** Items of a list are typed one per line; a line break inside an item is never needed. */
const LIST_TEXT_MAX = 60_000;

/**
 * Edits the structured content of a document section as a list of blocks (headings, paragraphs,
 * bulleted and numbered lists, highlighted-label lists, tables, page breaks), each in a bordered
 * row with Move up, Move down and Remove in a menu. Text takes **bold**, ==highlight== and
 * {placeholder} marks through `InlineMarksToolbar`. `errors` is keyed as `checkBlocks` keys it
 * ("2", "2.items.0"). Every block has a keyboard path; there is no drag and drop.
 */
export function RichBlocksEditor({
  label,
  value,
  onChange,
  maxBlocks,
  errors = {},
  disabled,
}: {
  /** Names the editor ("Scope"); used in every control's accessible name. */
  label: string;
  value: BlockDraft[];
  onChange: (next: BlockDraft[]) => void;
  maxBlocks: number;
  errors?: Record<string, string>;
  disabled?: boolean;
}) {
  const full = value.length >= maxBlocks;

  function replace(index: number, block: TemplateBlock) {
    onChange(value.map((entry, i) => (i === index ? { ...entry, block } : entry)));
  }
  function remove(index: number) {
    onChange(value.filter((_, i) => i !== index));
  }
  function move(index: number, direction: -1 | 1) {
    const to = index + direction;
    if (to < 0 || to >= value.length) return;
    const next = [...value];
    [next[index], next[to]] = [next[to], next[index]];
    onChange(next);
  }
  function add(type: BlockType) {
    if (full) return;
    onChange([...value, { key: newBlockKey(), block: emptyBlock(type) }]);
  }

  return (
    <div className="grid min-w-0 gap-3">
      {value.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No content yet. Add a block below.
        </p>
      ) : null}
      {value.map((entry, index) => {
        const messages = messagesForBlock(errors, index);
        const name = `${label}, block ${index + 1}, ${BLOCK_LABEL[entry.block.type]}`;
        return (
          <div
            key={entry.key}
            role="group"
            aria-label={name}
            className="grid min-w-0 gap-3 rounded-md border p-3"
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-muted-foreground">
                {index + 1}. {BLOCK_LABEL[entry.block.type]}
              </p>
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      disabled={disabled}
                      aria-label={`Actions for ${name}`}
                    />
                  }
                >
                  <HugeiconsIcon icon={MoreHorizontalIcon} strokeWidth={2} />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-40">
                  <DropdownMenuGroup>
                    <DropdownMenuItem
                      disabled={index === 0}
                      onClick={() => move(index, -1)}
                    >
                      Move up
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      disabled={index === value.length - 1}
                      onClick={() => move(index, 1)}
                    >
                      Move down
                    </DropdownMenuItem>
                  </DropdownMenuGroup>
                  <DropdownMenuSeparator />
                  <DropdownMenuGroup>
                    <DropdownMenuItem
                      variant="destructive"
                      onClick={() => remove(index)}
                    >
                      Remove
                    </DropdownMenuItem>
                  </DropdownMenuGroup>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>

            <BlockFields
              block={entry.block}
              disabled={disabled}
              errors={errors}
              index={index}
              onChange={(block) => replace(index, block)}
            />

            {messages.length > 0 ? (
              <ul role="alert" className="grid gap-0.5 text-sm text-destructive">
                {messages.map((message) => (
                  <li key={message}>{message}</li>
                ))}
              </ul>
            ) : null}
          </div>
        );
      })}

      <div className="flex flex-wrap items-center gap-3">
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={disabled || full}
                aria-label={`Add a block to ${label}`}
              />
            }
          >
            <HugeiconsIcon
              icon={Add01Icon}
              strokeWidth={2}
              data-icon="inline-start"
            />
            Add block
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-56">
            <DropdownMenuGroup>
              {BLOCK_TYPES.map((entry) => (
                <DropdownMenuItem
                  key={entry.type}
                  onClick={() => add(entry.type)}
                >
                  {entry.label}
                </DropdownMenuItem>
              ))}
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
        <p className="text-xs text-muted-foreground tabular-nums">
          {value.length} of {maxBlocks} blocks
        </p>
      </div>
    </div>
  );
}

function BlockFields({
  block,
  index,
  errors,
  disabled,
  onChange,
}: {
  block: TemplateBlock;
  index: number;
  errors: Record<string, string>;
  disabled?: boolean;
  onChange: (block: TemplateBlock) => void;
}) {
  const uid = useId();
  const bad = (suffix: string) => Boolean(errors[`${index}.${suffix}`]);

  switch (block.type) {
    case "heading":
      return (
        <div className="grid gap-3 sm:grid-cols-[10rem_minmax(0,1fr)]">
          <div className="grid content-start gap-1.5">
            <Label htmlFor={`${uid}-level`}>Level</Label>
            <OptionSelect
              id={`${uid}-level`}
              value={String(block.level)}
              options={LEVELS}
              disabled={disabled}
              onChange={(next) =>
                onChange({ ...block, level: Number(next) as 1 | 2 | 3 })
              }
            />
          </div>
          <MarkedTextField
            label="Heading"
            value={block.text}
            maxLength={BLOCK_HEADING_MAX_LENGTH}
            disabled={disabled}
            invalid={bad("text")}
            onChange={(text) => onChange({ ...block, text: text.replace(/\n/g, " ") })}
          />
        </div>
      );
    case "paragraph":
      return (
        <MarkedTextField
          label="Paragraph"
          value={block.text}
          maxLength={BLOCK_PARAGRAPH_MAX_LENGTH}
          multiline
          rows={4}
          disabled={disabled}
          invalid={bad("text")}
          onChange={(text) => onChange({ ...block, text })}
        />
      );
    case "bullets":
    case "numbered":
      return (
        <div className="grid gap-3">
          <MarkedTextField
            label={block.type === "bullets" ? "Bulleted list" : "Numbered list"}
            value={block.items.join("\n")}
            maxLength={LIST_TEXT_MAX}
            multiline
            rows={5}
            disabled={disabled}
            invalid={bad("items")}
            onChange={(text) => onChange({ ...block, items: text.split("\n") })}
          />
          <p className="-mt-1 text-xs text-muted-foreground">One item per line</p>
          {block.type === "numbered" ? (
            <div className="grid max-w-32 gap-1.5">
              <Label htmlFor={`${uid}-start`}>Start at</Label>
              <Input
                id={`${uid}-start`}
                inputMode="numeric"
                className="tabular-nums"
                value={Number.isFinite(block.start) ? String(block.start) : ""}
                disabled={disabled}
                aria-invalid={bad("start") ? true : undefined}
                onChange={(e) =>
                  onChange({
                    ...block,
                    start: e.target.value.trim() === "" ? NaN : Number(e.target.value),
                  })
                }
              />
            </div>
          ) : null}
        </div>
      );
    case "labelled":
      return (
        <div className="grid gap-3">
          {block.items.map((item, n) => (
            <div
              key={n}
              role="group"
              aria-label={`Row ${n + 1}`}
              className="grid gap-3 rounded-md bg-muted/40 p-3"
            >
              <div className="flex items-end gap-2">
                <div className="grid min-w-0 flex-1 gap-1.5">
                  <Label htmlFor={`${uid}-label-${n}`}>Label (row {n + 1})</Label>
                  <Input
                    id={`${uid}-label-${n}`}
                    value={item.label}
                    maxLength={BLOCK_LABEL_MAX_LENGTH}
                    disabled={disabled}
                    aria-invalid={bad(`items.${n}.label`) ? true : undefined}
                    onChange={(e) =>
                      onChange({
                        ...block,
                        items: block.items.map((row, i) =>
                          i === n ? { ...row, label: e.target.value } : row,
                        ),
                      })
                    }
                  />
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  disabled={disabled || block.items.length <= 1}
                  aria-label={`Remove row ${n + 1}`}
                  onClick={() =>
                    onChange({
                      ...block,
                      items: block.items.filter((_, i) => i !== n),
                    })
                  }
                >
                  <HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} />
                </Button>
              </div>
              <MarkedTextField
                label={`Text (row ${n + 1})`}
                value={item.text}
                maxLength={BLOCK_LABELLED_TEXT_MAX_LENGTH}
                multiline
                rows={2}
                disabled={disabled}
                invalid={bad(`items.${n}.text`)}
                onChange={(text) =>
                  onChange({
                    ...block,
                    items: block.items.map((row, i) =>
                      i === n ? { ...row, text } : row,
                    ),
                  })
                }
              />
            </div>
          ))}
          <div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={disabled || block.items.length >= BLOCK_LABELLED_ITEMS_MAX}
              onClick={() =>
                onChange({
                  ...block,
                  items: [...block.items, { label: "", text: "" }],
                })
              }
            >
              <HugeiconsIcon
                icon={Add01Icon}
                strokeWidth={2}
                data-icon="inline-start"
              />
              Add row
            </Button>
          </div>
        </div>
      );
    case "table":
      return <TableFields block={block} index={index} errors={errors} disabled={disabled} onChange={onChange} />;
    case "pageBreak":
      return (
        <p className="text-sm text-muted-foreground">
          Page break: what follows starts on a new page.
        </p>
      );
  }
}

function TableFields({
  block,
  index,
  errors,
  disabled,
  onChange,
}: {
  block: Extract<TemplateBlock, { type: "table" }>;
  index: number;
  errors: Record<string, string>;
  disabled?: boolean;
  onChange: (block: TemplateBlock) => void;
}) {
  const uid = useId();
  const bad = (suffix: string) => Boolean(errors[`${index}.${suffix}`]);

  function setColumn(c: number, text: string) {
    onChange({
      ...block,
      columns: block.columns.map((col, i) => (i === c ? text : col)),
    });
  }
  function setCell(r: number, c: number, text: string) {
    onChange({
      ...block,
      rows: block.rows.map((row, i) =>
        i === r ? row.map((cell, j) => (j === c ? text : cell)) : row,
      ),
    });
  }
  function addColumn() {
    if (block.columns.length >= BLOCK_TABLE_COLUMNS_MAX) return;
    onChange({
      ...block,
      columns: [...block.columns, ""],
      rows: block.rows.map((row) => [...row, ""]),
    });
  }
  function removeColumn(c: number) {
    if (block.columns.length <= 1) return;
    onChange({
      ...block,
      columns: block.columns.filter((_, i) => i !== c),
      rows: block.rows.map((row) => row.filter((_, i) => i !== c)),
    });
  }
  function addRow() {
    if (block.rows.length >= BLOCK_TABLE_ROWS_MAX) return;
    onChange({ ...block, rows: [...block.rows, block.columns.map(() => "")] });
  }
  function removeRow(r: number) {
    if (block.rows.length <= 1) return;
    onChange({ ...block, rows: block.rows.filter((_, i) => i !== r) });
  }

  return (
    <div className="grid gap-3">
      <div className="-mx-1 overflow-x-auto px-1 pb-1">
        <table className="w-max min-w-full border-separate border-spacing-1.5">
          <thead>
            <tr>
              {block.columns.map((column, c) => (
                <th key={c} scope="col" className="min-w-44 text-start align-bottom font-normal">
                  <div className="flex items-end gap-1">
                    <div className="grid min-w-0 flex-1 gap-1">
                      <Label htmlFor={`${uid}-col-${c}`} className="text-xs">
                        Column {c + 1} heading
                      </Label>
                      <Input
                        id={`${uid}-col-${c}`}
                        value={column}
                        maxLength={BLOCK_TABLE_COLUMN_MAX_LENGTH}
                        disabled={disabled}
                        aria-invalid={bad(`columns.${c}`) ? true : undefined}
                        onChange={(e) => setColumn(c, e.target.value)}
                      />
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      disabled={disabled || block.columns.length <= 1}
                      aria-label={`Remove column ${c + 1}`}
                      onClick={() => removeColumn(c)}
                    >
                      <HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} />
                    </Button>
                  </div>
                </th>
              ))}
              <th className="w-px">
                <span className="sr-only">Row actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {block.rows.map((row, r) => (
              <tr key={r}>
                {row.map((cell, c) => (
                  <td key={c} className="align-top">
                    <Textarea
                      aria-label={`Row ${r + 1}, column ${c + 1}`}
                      rows={1}
                      value={cell}
                      maxLength={BLOCK_TABLE_CELL_MAX_LENGTH}
                      disabled={disabled}
                      aria-invalid={bad(`rows.${r}.${c}`) ? true : undefined}
                      className="min-h-9 px-3 py-2"
                      onChange={(e) => setCell(r, c, e.target.value)}
                    />
                  </td>
                ))}
                <td className="align-top">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    disabled={disabled || block.rows.length <= 1}
                    aria-label={`Remove row ${r + 1}`}
                    onClick={() => removeRow(r)}
                  >
                    <HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} />
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">
        Cells can use **bold**, ==highlight== and {"{placeholders}"}. A line
        break inside a cell is allowed.
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled || block.rows.length >= BLOCK_TABLE_ROWS_MAX}
          onClick={addRow}
        >
          <HugeiconsIcon icon={Add01Icon} strokeWidth={2} data-icon="inline-start" />
          Add row
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled || block.columns.length >= BLOCK_TABLE_COLUMNS_MAX}
          onClick={addColumn}
        >
          <HugeiconsIcon icon={Add01Icon} strokeWidth={2} data-icon="inline-start" />
          Add column
        </Button>
        <div className="flex items-center gap-2">
          <Switch
            id={`${uid}-numbered`}
            size="sm"
            checked={block.numbered}
            disabled={disabled}
            onCheckedChange={(checked) => onChange({ ...block, numbered: checked })}
          />
          <Label htmlFor={`${uid}-numbered`}>Numbered rows</Label>
        </div>
      </div>
    </div>
  );
}
