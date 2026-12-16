import { TAG_COLORS, type TagColor } from '../common/constants';

/** Tag.color is free text in the database; anything outside the palette is no colour. */
export function toTagColor(value: unknown): TagColor | null {
  return TAG_COLORS.find((color) => color === value) ?? null;
}

export type TagRef = { id: string; name: string; color: TagColor | null };

/** Every TagRef that leaves the API goes through here. */
export function toTagRef(row: {
  id: string;
  name: string;
  color: string | null;
}): TagRef {
  return { id: row.id, name: row.name, color: toTagColor(row.color) };
}
