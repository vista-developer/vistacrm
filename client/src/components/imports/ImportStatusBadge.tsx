import { HugeiconsIcon } from "@hugeicons/react";
import { Badge } from "@/components/ui/badge";
import { IMPORT_STATUS } from "@/lib/imports";
import { cn } from "@/lib/utils";
import type { ImportStatus } from "@/types";

/** An import's state in words and an icon, never by colour alone. */
export function ImportStatusBadge({ status }: { status: ImportStatus }) {
  const info = IMPORT_STATUS[status];
  return (
    <Badge
      variant={info.variant}
      className={cn(info.muted && "text-muted-foreground")}
    >
      <HugeiconsIcon
        icon={info.icon}
        strokeWidth={2}
        data-icon="inline-start"
        aria-hidden
        className={info.spin ? "motion-safe:animate-spin" : undefined}
      />
      {info.label}
    </Badge>
  );
}
