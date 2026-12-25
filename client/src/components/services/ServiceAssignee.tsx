import { UserAvatar } from "@/components/common/UserAvatar";
import { NOT_ASSIGNED } from "@/lib/service-work";
import { cn } from "@/lib/utils";
import type { PersonRef, UserRef } from "@/types";

/**
 * Who does the work: a small round picture (or initials) and the name. No one: "Not assigned" in
 * muted text. An inactive person shows "(inactive)" until an admin reassigns the work.
 */
export function ServiceAssignee({
  person,
  className,
}: {
  person: (UserRef & Partial<Pick<PersonRef, "avatar">>) | null;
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
      <UserAvatar person={person} size="sm" decorative />
      <span className="truncate text-muted-foreground">
        <span className="sr-only">Done by </span>
        {person.name}
        {person.isActive ? null : " (inactive)"}
      </span>
    </span>
  );
}
