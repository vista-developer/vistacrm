"use client";

import { useEffect } from "react";
import { PermissionGate } from "@/components/auth/PermissionGate";
import { OnboardingWizard } from "@/components/billing/OnboardingWizard";
import { Button } from "@/components/ui/button";
import { useExitableDialog } from "@/hooks/useExitableDialog";
import { usePermission } from "@/hooks/usePermission";
import { useGetDealEngagementQuery } from "@/store/api/billingApi";

/**
 * "Set up client": opens the setup sheet for a deal. Show it only when the deal can be set up
 * (`DealEngagement.canStart`). UX only: the server decides.
 */
export function SetUpClientButton({
  dealId,
  variant = "default",
  size,
}: {
  dealId: string;
  variant?: "default" | "outline";
  size?: "sm" | "default";
}) {
  const dialog = useExitableDialog<true>();
  const { hide } = dialog;
  useEffect(() => hide, [hide]);
  return (
    <PermissionGate module="BILLING" action="create">
      <Button
        type="button"
        variant={variant}
        size={size}
        onClick={() => dialog.show(true)}
      >
        Set up client
      </Button>
      <OnboardingWizard
        open={dialog.open}
        session={dialog.session}
        openedAt={dialog.openedAt}
        dealId={dealId}
        engagement={null}
        onClose={dialog.hide}
        onExited={dialog.clear}
      />
    </PermissionGate>
  );
}

/** The deal header's primary action: shown only when the deal can be set up as a client. */
export function DealSetUpAction({ dealId }: { dealId: string }) {
  const canView = usePermission("BILLING", "view");
  const { data } = useGetDealEngagementQuery(dealId, { skip: !canView });
  if (!data?.canStart) return null;
  return <SetUpClientButton dealId={dealId} size="sm" />;
}
