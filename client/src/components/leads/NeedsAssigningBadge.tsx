import { HugeiconsIcon } from "@hugeicons/react";
import { UserAdd01Icon } from "@hugeicons/core-free-icons";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

/**
 * "Needs assigning": an automatic lead that waits with its holding person until a manager or admin
 * assigns it. An outline Badge with an icon and the words, so colour is not the signal.
 */
export function NeedsAssigningBadge({ className }: { className?: string }) {
  return (
    <Badge
      variant="outline"
      className={cn(
        "h-5 gap-1 px-2",
        className,
      )}
    >
      <HugeiconsIcon icon={UserAdd01Icon} strokeWidth={2} aria-hidden />
      Needs assigning
    </Badge>
  );
}
