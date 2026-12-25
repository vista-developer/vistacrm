import { HugeiconsIcon } from "@hugeicons/react";
import {
  Alert02Icon,
  CheckmarkCircle02Icon,
  CircleIcon,
  Settings02Icon,
} from "@hugeicons/core-free-icons";
import { Badge } from "@/components/ui/badge";
import type { IntegrationBadgeState } from "@/lib/integrations";

const BADGE: Record<
  IntegrationBadgeState,
  {
    label: string;
    variant: "default" | "destructive" | "secondary" | "outline";
    icon: typeof CircleIcon;
  }
> = {
  CONNECTED: { label: "Connected", variant: "default", icon: CheckmarkCircle02Icon },
  NEEDS_ATTENTION: { label: "Needs attention", variant: "destructive", icon: Alert02Icon },
  NOT_CONNECTED: { label: "Not connected", variant: "secondary", icon: CircleIcon },
  NOT_SET_UP: { label: "Not set up on the server", variant: "outline", icon: Settings02Icon },
};

/** Connection state with an icon and the words, so colour is never the only signal. */
export function IntegrationStatusBadge({ state }: { state: IntegrationBadgeState }) {
  const { label, variant, icon } = BADGE[state];
  return (
    <Badge variant={variant} className="h-6 gap-1.5 px-2.5">
      <HugeiconsIcon icon={icon} strokeWidth={2} aria-hidden />
      {label}
    </Badge>
  );
}
