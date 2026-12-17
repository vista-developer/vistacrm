import { HugeiconsIcon } from "@hugeicons/react";
import {
  CancelCircleIcon,
  CheckmarkCircle02Icon,
  CircleIcon,
} from "@hugeicons/core-free-icons";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { PipelineStageType } from "@/types";

export const STAGE_ICON: Record<PipelineStageType, typeof CircleIcon> = {
  OPEN: CircleIcon,
  WON: CheckmarkCircle02Icon,
  LOST: CancelCircleIcon,
};

/** Stage as a solid badge: the stage colour, white text and an icon, so colour is not the only signal. */
const STAGE_COLOR: Record<PipelineStageType, string> = {
  OPEN: "bg-stage-open text-stage-foreground",
  WON: "bg-stage-won text-stage-foreground",
  LOST: "bg-stage-lost text-stage-foreground",
};

/** The stage colour as a small dot (board column headers). Same tokens as the badge. */
export const STAGE_DOT: Record<PipelineStageType, string> = {
  OPEN: "bg-stage-open",
  WON: "bg-stage-won",
  LOST: "bg-stage-lost",
};

export function StageBadge({
  name,
  type,
  className,
}: {
  name: string;
  type: PipelineStageType;
  className?: string;
}) {
  return (
    <Badge
      title={name}
      className={cn("h-6 max-w-full gap-1.5 border-0 px-3", STAGE_COLOR[type], className)}
    >
      <HugeiconsIcon
        icon={STAGE_ICON[type]}
        strokeWidth={2}
        aria-hidden
        className="size-3! shrink-0 text-stage-foreground"
      />
      <span className="max-w-48 truncate">{name}</span>
    </Badge>
  );
}
