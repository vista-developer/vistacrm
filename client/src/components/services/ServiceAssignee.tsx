import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { NOT_ASSIGNED } from "@/lib/service-work";
import { cn } from "@/lib/utils";
import type { UserRef } from "@/types";

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const first = parts[0]?.[0] ?? "";
  const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? "") : "";
  return (first + last).toUpperCase();
}

/**
 * Who does the work: a small round initials badge and the name. No one: "Not assigned" in muted
 * text. An inactive person shows "(inactive)" until an admin reassigns the work.
 */
export function ServiceAssignee({
  person,
  className,
}: {
  person: UserRef | null;
  className?: string;
}) {
  if (!person) {
    return (
      <span className={cn("text-xs text-muted-foreground", className)}>
        {NOT_ASSIGNED}
      </span>
    );
  }
  return (
    <span
      className={cn("flex min-w-0 items-center gap-1.5 text-xs", className)}
      title={person.name}
    >
      <Avatar size="sm" aria-hidden>
        <AvatarFallback>{initialsOf(person.name)}</AvatarFallback>
      </Avatar>
      <span className="truncate text-muted-foreground">
        <span className="sr-only">Done by </span>
        {person.name}
        {person.isActive ? null : " (inactive)"}
      </span>
    </span>
  );
}
