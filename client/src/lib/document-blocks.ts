import {
  BLOCK_HEADING_MAX_LENGTH,
  BLOCK_LABELLED_ITEMS_MAX,
  BLOCK_LABELLED_TEXT_MAX_LENGTH,
  BLOCK_LABEL_MAX_LENGTH,
  BLOCK_LIST_ITEMS_MAX,
  BLOCK_LIST_ITEM_MAX_LENGTH,
  BLOCK_NUMBER_START_MAX,
  BLOCK_PARAGRAPH_MAX_LENGTH,
  BLOCK_TABLE_CELL_MAX_LENGTH,
  BLOCK_TABLE_COLUMNS_MAX,
  BLOCK_TABLE_COLUMN_MAX_LENGTH,
  BLOCK_TABLE_ROWS_MAX,
} from "@/lib/constants";
import type { TemplateBlock } from "@/types";

/**
 * The block format of templates and quotation texts (plan 19a 4.3 and 5.3), as the editor holds
 * it. Mirrors the server's limits for quick messages; the server decides. No HTML anywhere: text
 * has three marks, **bold**, ==highlight== and {placeholder}.
 */

export type BlockType = TemplateBlock["type"];

/** A block with a key that is stable while it is edited, moved or reordered. */
export type BlockDraft = { key: string; block: TemplateBlock };

export const BLOCK_TYPES: { type: BlockType; label: string }[] = [
  { type: "heading", label: "Heading" },
  { type: "paragraph", label: "Paragraph" },
  { type: "bullets", label: "Bulleted list" },
  { type: "numbered", label: "Numbered list" },
  { type: "labelled", label: "Highlighted-label list" },
  { type: "table", label: "Table" },
  { type: "pageBreak", label: "Page break" },
];

export const BLOCK_LABEL: Record<BlockType, string> = Object.fromEntries(
  BLOCK_TYPES.map((entry) => [entry.type, entry.label]),
) as Record<BlockType, string>;

export const PLACEHOLDERS: { name: string; label: string }[] = [
  { name: "client", label: "Client name" },
  { name: "attention", label: "Attention (contact)" },
  { name: "service", label: "Service title" },
  { name: "contractPeriod", label: "Contract period" },
  { name: "number", label: "Quotation number" },
  { name: "date", label: "Date" },
  { name: "validUntil", label: "Valid until" },
  { name: "company", label: "Your company name" },
];

const PLACEHOLDER_NAMES = PLACEHOLDERS.map((p) => p.name);

let counter = 0;
export function newBlockKey(): string {
  counter += 1;
  return `block-${counter}`;
}

export function emptyBlock(type: BlockType): TemplateBlock {
  switch (type) {
    case "heading":
      return { type, level: 2, text: "" };
    case "paragraph":
      return { type, text: "" };
    case "bullets":
      return { type, items: [""] };
    case "numbered":
      return { type, items: [""], start: 1 };
    case "labelled":
      return { type, items: [{ label: "", text: "" }] };
    case "table":
      return {
        type,
        columns: ["", ""],
        rows: [["", ""]],
        numbered: false,
      };
    case "pageBreak":
      return { type };
  }
}

export function toDrafts(blocks: TemplateBlock[] | null): BlockDraft[] {
  return (blocks ?? []).map((block) => ({
    key: newBlockKey(),
    block: structuredClone(block),
  }));
}

/**
 * What would be sent: empty list lines are dropped (a list is typed one item per line, so empty
 * lines exist while typing); nothing else is changed.
 */
export function cleanBlocks(drafts: BlockDraft[]): TemplateBlock[] {
  return drafts.map(({ block }): TemplateBlock => {
    switch (block.type) {
      case "bullets":
      case "numbered":
        return {
          ...block,
          items: block.items.filter((item) => item.trim() !== ""),
        };
      case "labelled":
        return {
          ...block,
          items: block.items.filter(
            (item) => item.label.trim() !== "" || item.text.trim() !== "",
          ),
        };
      default:
        return block;
    }
  });
}

export function blocksSignature(drafts: BlockDraft[]): string {
  return JSON.stringify(cleanBlocks(drafts));
}

/**
 * Quick limit checks of cleaned blocks. Keys are `"<block>"` for the block as a whole and
 * `"<block>.<field>.<n>"` for a part of it, like `2.items.0`. Values are plain messages.
 */
export function checkBlocks(blocks: TemplateBlock[]): Record<string, string> {
  const errors: Record<string, string> = {};
  const fewer = (max: number) => `Use ${max} characters or fewer`;
  blocks.forEach((block, i) => {
    switch (block.type) {
      case "heading":
        if (!block.text.trim()) errors[`${i}.text`] = "Enter the heading";
        else if (block.text.length > BLOCK_HEADING_MAX_LENGTH)
          errors[`${i}.text`] = fewer(BLOCK_HEADING_MAX_LENGTH);
        break;
      case "paragraph":
        if (!block.text.trim())
          errors[`${i}.text`] = "Enter text, or remove the empty paragraph";
        else if (block.text.length > BLOCK_PARAGRAPH_MAX_LENGTH)
          errors[`${i}.text`] = fewer(BLOCK_PARAGRAPH_MAX_LENGTH);
        break;
      case "bullets":
      case "numbered":
        if (block.items.length === 0)
          errors[`${i}.items`] = "Add at least one item, or remove the list";
        else if (block.items.length > BLOCK_LIST_ITEMS_MAX)
          errors[`${i}.items`] = `Use ${BLOCK_LIST_ITEMS_MAX} items or fewer`;
        block.items.forEach((item, n) => {
          if (item.length > BLOCK_LIST_ITEM_MAX_LENGTH)
            errors[`${i}.items.${n}`] = `Item ${n + 1}: ${fewer(BLOCK_LIST_ITEM_MAX_LENGTH)}`;
        });
        if (
          block.type === "numbered" &&
          (!Number.isInteger(block.start) ||
            block.start < 1 ||
            block.start > BLOCK_NUMBER_START_MAX)
        )
          errors[`${i}.start`] = `Start at a number from 1 to ${BLOCK_NUMBER_START_MAX}`;
        break;
      case "labelled":
        if (block.items.length === 0)
          errors[`${i}.items`] = "Add at least one row, or remove the list";
        else if (block.items.length > BLOCK_LABELLED_ITEMS_MAX)
          errors[`${i}.items`] = `Use ${BLOCK_LABELLED_ITEMS_MAX} rows or fewer`;
        block.items.forEach((item, n) => {
          if (!item.label.trim())
            errors[`${i}.items.${n}.label`] = `Row ${n + 1}: enter the label`;
          else if (item.label.length > BLOCK_LABEL_MAX_LENGTH)
            errors[`${i}.items.${n}.label`] = `Row ${n + 1}: ${fewer(BLOCK_LABEL_MAX_LENGTH)}`;
          if (item.text.length > BLOCK_LABELLED_TEXT_MAX_LENGTH)
            errors[`${i}.items.${n}.text`] = `Row ${n + 1}: ${fewer(BLOCK_LABELLED_TEXT_MAX_LENGTH)}`;
        });
        break;
      case "table":
        if (
          block.columns.length < 1 ||
          block.columns.length > BLOCK_TABLE_COLUMNS_MAX
        )
          errors[`${i}.columns`] = `Use 1 to ${BLOCK_TABLE_COLUMNS_MAX} columns`;
        if (block.rows.length < 1 || block.rows.length > BLOCK_TABLE_ROWS_MAX)
          errors[`${i}.rows`] = `Use 1 to ${BLOCK_TABLE_ROWS_MAX} rows`;
        block.columns.forEach((column, n) => {
          if (column.length > BLOCK_TABLE_COLUMN_MAX_LENGTH)
            errors[`${i}.columns.${n}`] = `Column ${n + 1}: ${fewer(BLOCK_TABLE_COLUMN_MAX_LENGTH)}`;
        });
        block.rows.forEach((row, r) =>
          row.forEach((cell, n) => {
            if (cell.length > BLOCK_TABLE_CELL_MAX_LENGTH)
              errors[`${i}.rows.${r}.${n}`] = `Row ${r + 1}, column ${n + 1}: ${fewer(BLOCK_TABLE_CELL_MAX_LENGTH)}`;
          }),
        );
        break;
      case "pageBreak":
        break;
    }
  });
  return errors;
}

/**
 * Turns a server field path such as `content.sections[3].blocks[2].items[0]` or `scope[1].text`
 * into the key `checkBlocks` uses (`2.items.0`). Returns null when the path is not about blocks.
 */
export function blockKeyFromServerPath(path: string): string | null {
  const dotted = path.replace(/\[(\d+)\]/g, ".$1");
  const match = /(?:^|\.)blocks\.(\d.*)$/.exec(dotted);
  if (match) return match[1];
  const bare = /^(?:intro|scope|terms)\.(\d.*)$/.exec(dotted);
  return bare ? bare[1] : null;
}

/** The messages that belong to block `index`, in key order. */
export function messagesForBlock(
  errors: Record<string, string>,
  index: number,
): string[] {
  const own = `${index}`;
  return Object.entries(errors)
    .filter(([key]) => key === own || key.startsWith(`${own}.`))
    .map(([, message]) => message);
}

// ---------------------------------------------------------------------------------------------
// Marks

export type Wrapped = { value: string; start: number; end: number };

/**
 * Wraps the selection in a mark (`**` or `==`). Nothing selected inserts an empty pair and puts
 * the caret between them. The returned selection is the text inside the mark.
 */
export function wrapSelection(
  value: string,
  start: number,
  end: number,
  marker: "**" | "==",
): Wrapped {
  const from = Math.max(0, Math.min(start, end));
  const to = Math.max(start, end);
  const inner = value.slice(from, to);
  const next = `${value.slice(0, from)}${marker}${inner}${marker}${value.slice(to)}`;
  return {
    value: next,
    start: from + marker.length,
    end: from + marker.length + inner.length,
  };
}

/** Inserts `{name}` at the selection. */
export function insertPlaceholder(
  value: string,
  start: number,
  end: number,
  name: string,
): Wrapped {
  const from = Math.max(0, Math.min(start, end));
  const to = Math.max(start, end);
  const token = `{${name}}`;
  const next = `${value.slice(0, from)}${token}${value.slice(to)}`;
  return { value: next, start: from + token.length, end: from + token.length };
}

export type InlineToken =
  | { kind: "text"; text: string }
  | { kind: "bold"; children: InlineToken[] }
  | { kind: "mark"; children: InlineToken[] }
  | { kind: "placeholder"; name: string };

const PLACEHOLDER_PATTERN = new RegExp(`\\{(${PLACEHOLDER_NAMES.join("|")})\\}`, "g");
const MARK_PATTERN = /\*\*(.+?)\*\*|==(.+?)==/g;

function placeholdersOnly(text: string): InlineToken[] {
  const tokens: InlineToken[] = [];
  let last = 0;
  for (const match of text.matchAll(PLACEHOLDER_PATTERN)) {
    if (match.index > last)
      tokens.push({ kind: "text", text: text.slice(last, match.index) });
    tokens.push({ kind: "placeholder", name: match[1] });
    last = match.index + match[0].length;
  }
  if (last < text.length) tokens.push({ kind: "text", text: text.slice(last) });
  return tokens;
}

/**
 * Reads one line of marked text like the server does (plan 19a 5.3): non-greedy pairs, never
 * across a line break, unmatched markers stay as typed, unknown {names} stay as typed. The viewer
 * turns the tokens into React elements, so nothing here is ever HTML.
 */
export function tokenizeLine(line: string): InlineToken[] {
  const tokens: InlineToken[] = [];
  let last = 0;
  for (const match of line.matchAll(MARK_PATTERN)) {
    if (match.index > last)
      tokens.push(...placeholdersOnly(line.slice(last, match.index)));
    const bold = match[1] !== undefined;
    tokens.push({
      kind: bold ? "bold" : "mark",
      children: placeholdersOnly(bold ? match[1] : match[2]),
    });
    last = match.index + match[0].length;
  }
  if (last < line.length) tokens.push(...placeholdersOnly(line.slice(last)));
  return tokens;
}

/** The lines of a marked text (line breaks are kept inside a paragraph). */
export function splitLines(text: string): string[] {
  return text.replace(/\r\n?/g, "\n").split("\n");
}

/** Counter text near a limit; null while there is plenty of room. */
export function counterText(length: number, max: number): string | null {
  return length >= max * 0.8 ? `${length} / ${max}` : null;
}
