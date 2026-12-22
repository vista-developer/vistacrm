"use client";

import { HugeiconsIcon } from "@hugeicons/react";
import { AlertCircleIcon, Loading03Icon } from "@hugeicons/core-free-icons";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { useInstantDay } from "@/hooks/useInstantDay";
import type { AutoProformaView } from "@/types";

/**
 * How the automatic first proforma (made after the client accepted online) went: a line while it
 * is on its way, an alert with the server's words when a person is needed, a muted line when it
 * went out. Nothing when there is nothing to say. Shown on the quotation and on the proforma.
 */
export function AutoProformaNotice({
  automatic,
  pendingText,
}: {
  automatic: AutoProformaView;
  /** What the pending line says on this page. */
  pendingText: string;
}) {
  const dayOf = useInstantDay();
  if (automatic.status === "PENDING") {
    return (
      <p
        role="status"
        className="flex items-center gap-2 text-sm text-muted-foreground"
      >
        <HugeiconsIcon
          icon={Loading03Icon}
          strokeWidth={2}
          aria-hidden
          className="size-4 shrink-0 animate-spin"
        />
        {pendingText}
      </p>
    );
  }
  if (automatic.status === "NEEDS_ATTENTION") {
    return (
      <Alert>
        <HugeiconsIcon icon={AlertCircleIcon} strokeWidth={2} aria-hidden />
        <AlertDescription>
          {automatic.message ?? "The automatic proforma needs you."}
        </AlertDescription>
      </Alert>
    );
  }
  const text =
    automatic.message ??
    (automatic.emailedAt
      ? `Sent to the client automatically on ${dayOf(automatic.emailedAt)}`
      : null);
  return text ? (
    <p className="text-sm text-muted-foreground">{text}</p>
  ) : null;
}
