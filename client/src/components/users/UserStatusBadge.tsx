import { HugeiconsIcon } from "@hugeicons/react";
import {
  CheckmarkCircle02Icon,
  Mail01Icon,
  UserBlock01Icon,
} from "@hugeicons/core-free-icons";
import { Badge } from "@/components/ui/badge";
import type { UserStatus } from "@/types";

const STATUS = {
  ACTIVE: { label: "Active", variant: "default", icon: CheckmarkCircle02Icon },
  INVITED: { label: "Invited", variant: "secondary", icon: Mail01Icon },
  INACTIVE: { label: "Inactive", variant: "outline", icon: UserBlock01Icon },
} as const;

export function UserStatusBadge({ status }: { status: UserStatus }) {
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
