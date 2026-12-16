import { Badge } from "@/components/ui/badge";
import { tagColorClass } from "@/lib/tag-colors";
import { cn } from "@/lib/utils";
import type { TagRef } from "@/types";

/**
 * A tag as a badge. A tag with a colour has that colour's soft background and darker text of the
 * same hue (no border, no icon); a tag without a colour is the neutral grey badge. The name is
 * always there, so colour is never the only signal.
 */
export function TagBadge({
  tag,
  className,
}: {
  tag: Pick<TagRef, "name" | "color">;
  className?: string;
}) {
  const colorClass = tagColorClass(tag.color);
  return (
    <Badge variant="secondary" className={cn("max-w-40", colorClass, className)}>
      <span className="truncate" title={tag.name}>
        {tag.name}
      </span>
    </Badge>
  );
}
