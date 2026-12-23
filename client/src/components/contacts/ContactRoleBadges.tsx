import { Badge } from "@/components/ui/badge";

/** "Primary", "Billing" and "Documents" badges. Always text, never colour alone. Renders nothing without a role. */
export function ContactRoleBadges({
  isPrimary,
  isBillingContact,
  isDocumentsContact = false,
}: {
  isPrimary: boolean;
  isBillingContact: boolean;
  /** Marked "Sends documents" (asked for documents for service work). */
  isDocumentsContact?: boolean;
}) {
  if (!isPrimary && !isBillingContact && !isDocumentsContact) return null;
  return (
    <span className="flex items-center gap-1">
      {isPrimary ? <Badge variant="secondary">Primary</Badge> : null}
      {isBillingContact ? <Badge variant="outline">Billing</Badge> : null}
      {isDocumentsContact ? <Badge variant="outline">Documents</Badge> : null}
    </span>
  );
}
