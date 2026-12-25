import { UserAvatar } from "@/components/common/UserAvatar";
import { cn } from "@/lib/utils";
import type { AvatarRef } from "@/types";

/**
 * A small picture (or initials) and the name, on one line. An inactive person shows "(inactive)".
 * Keeps a list row at its normal height.
 */
export function PersonChip({
  person,
  className,
}: {
  person: { name: string; isActive?: boolean; avatar?: AvatarRef | null };
  className?: string;
}) {
  return (
    <span
      className={cn("flex min-w-0 items-center gap-1.5", className)}
      title={person.name}
    >
      <UserAvatar person={person} size="sm" decorative />
      <span className="truncate">
        {person.name}
        {person.isActive === false ? (
          <span className="text-muted-foreground"> (inactive)</span>
        ) : null}
      </span>
    </span>
  );
}
