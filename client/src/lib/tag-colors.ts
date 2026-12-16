import type { TagColor } from "@/types";

/**
 * Tag colours (feature 09). A coloured tag has a soft background and a darker text of the same
 * hue (light text on a deep background in dark theme), from the `--tag-<color>-bg` and
 * `--tag-<color>-fg` tokens. Each pair is at least 4.5:1 in both themes. A tag without a colour
 * stays the neutral badge. Classes are full literals so Tailwind keeps them.
 */
export const TAG_COLORS: { key: TagColor; label: string; className: string }[] =
  [
    { key: "blue", label: "Blue", className: "bg-tag-blue-bg text-tag-blue-fg" },
    {
      key: "violet",
      label: "Violet",
      className: "bg-tag-violet-bg text-tag-violet-fg",
    },
    { key: "teal", label: "Teal", className: "bg-tag-teal-bg text-tag-teal-fg" },
    {
      key: "amber",
      label: "Amber",
      className: "bg-tag-amber-bg text-tag-amber-fg",
    },
    { key: "rose", label: "Rose", className: "bg-tag-rose-bg text-tag-rose-fg" },
    {
      key: "green",
      label: "Green",
      className: "bg-tag-green-bg text-tag-green-fg",
    },
  ];

/** Background and text classes for a colour, or undefined for no colour. */
export function tagColorClass(color: TagColor | null): string | undefined {
  return TAG_COLORS.find((c) => c.key === color)?.className;
}
