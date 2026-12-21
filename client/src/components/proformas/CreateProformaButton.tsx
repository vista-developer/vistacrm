"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { PermissionGate } from "@/components/auth/PermissionGate";
import { CreateProformaDialog } from "@/components/proformas/CreateProformaDialog";
import { Button } from "@/components/ui/button";
import { useExitableDialog } from "@/hooks/useExitableDialog";

/**
 * "Create proforma": opens the create dialog for a deal and goes to the new draft. Used on the
 * deal's Proformas tab and on an accepted quotation. UX only: the server decides.
 */
export function CreateProformaButton({
  dealId,
  variant = "outline",
  disabled,
}: {
  dealId: string;
  variant?: "default" | "outline";
  disabled?: boolean;
}) {
  const router = useRouter();
  const dialog = useExitableDialog<true>();
  const { hide } = dialog;
  useEffect(() => hide, [hide]);
  return (
    <PermissionGate module="PROFORMAS" action="create">
      <Button
        type="button"
        variant={variant}
        disabled={disabled}
        onClick={() => dialog.show(true)}
      >
        Create proforma
      </Button>
      <CreateProformaDialog
        open={dialog.open}
        session={dialog.session}
        dealId={dealId}
        onClose={dialog.hide}
        onExited={dialog.clear}
        onCreated={(created) => router.push(`/proformas/${created.id}?from=deal`)}
      />
    </PermissionGate>
  );
}
