import { Badge } from "@/components/ui/badge";

/** "Primary" and "Billing" badges. Always text, never colour alone. Renders nothing without a role. */
export function ContactRoleBadges({
  isPrimary,
  isBillingContact,
}: {
  isPrimary: boolean;
  isBillingContact: boolean;
}) {
  if (!isPrimary && !isBillingContact) return null;
  return (
    <span className="flex items-center gap-1">
      {isPrimary ? <Badge variant="secondary">Primary</Badge> : null}
      {isBillingContact ? <Badge variant="outline">Billing</Badge> : null}
    </span>
  );
}
