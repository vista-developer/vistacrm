import { HugeiconsIcon } from "@hugeicons/react";
import {
  CancelCircleIcon,
  CheckmarkCircle02Icon,
  Clock01Icon,
  PauseCircleIcon,
} from "@hugeicons/core-free-icons";
import { Badge } from "@/components/ui/badge";
import type { AccountStatus } from "@/types";

const STATUS = {
  PROSPECT: { label: "Prospect", variant: "outline", icon: Clock01Icon },
  ACTIVE: { label: "Active", variant: "default", icon: CheckmarkCircle02Icon },
  PAUSED: { label: "Paused", variant: "secondary", icon: PauseCircleIcon },
  CHURNED: { label: "Churned", variant: "destructive", icon: CancelCircleIcon },
} as const;

export const ACCOUNT_STATUS_ITEMS = (
  Object.keys(STATUS) as AccountStatus[]
).map((value) => ({ value, label: STATUS[value].label }));

export function AccountStatusBadge({ status }: { status: AccountStatus }) {
  const config = STATUS[status];
  return (
    <Badge variant={config.variant}>
      <HugeiconsIcon
        icon={config.icon}
        strokeWidth={2}
        data-icon="inline-start"
        aria-hidden
      />
      {config.label}
    </Badge>
  );
}
