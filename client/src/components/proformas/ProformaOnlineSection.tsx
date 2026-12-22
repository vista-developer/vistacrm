"use client";

import { HugeiconsIcon } from "@hugeicons/react";
import {
  Copy01Icon,
  Link01Icon,
  MoreHorizontalIcon,
} from "@hugeicons/core-free-icons";
import { OnlinePaymentList } from "@/components/quotations/OnlinePaymentList";
import type { ProformaActions } from "@/components/proformas/useProformaActions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useCompanyTimeZone } from "@/hooks/useCompanyTimeZone";
import { fullDateTime } from "@/lib/relative-time";
import type { ProformaDetail } from "@/types";

/**
 * The online link of a sent proforma: copy, replace or turn off the link, see whether the client
 * opened it, switch online payment, and read the payment attempts. Buttons follow the server's
 * `actions`; the link address is null unless the reader may send.
 */
export function ProformaOnlineSection({
  proforma,
  actions,
}: {
  proforma: ProformaDetail;
  actions: ProformaActions;
}) {
  const zone = useCompanyTimeZone();
  const { online } = proforma;
  const { link } = online;
  const a = proforma.actions;
  const locked = proforma.sending;
  const paymentAvailable = online.gateway !== "OFF";
  const switchOn = online.canPayAmount && link !== null && link.allowPayment;

  return (
    <section aria-label="Online link" className="grid gap-4">
      <div className="grid gap-2">
        <h3 className="text-sm font-medium">Online link</h3>
        {link ? (
          <div className="flex flex-wrap items-center gap-2">
            {link.url ? (
              <Button
                type="button"
                variant="outline"
                disabled={locked}
                onClick={() => void actions.copyLink(proforma)}
              >
                <HugeiconsIcon icon={Copy01Icon} strokeWidth={2} data-icon="inline-start" />
                Copy link
              </Button>
            ) : null}
            {a.link ? (
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      aria-label="Link options"
                      disabled={locked}
                    />
                  }
                >
                  <HugeiconsIcon icon={MoreHorizontalIcon} strokeWidth={2} />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="w-52">
                  <DropdownMenuGroup>
                    <DropdownMenuItem onClick={() => actions.replaceLink(proforma)}>
                      Make a new link
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      variant="destructive"
                      onClick={() => actions.turnOffLink(proforma)}
                    >
                      Turn off link
                    </DropdownMenuItem>
                  </DropdownMenuGroup>
                </DropdownMenuContent>
              </DropdownMenu>
            ) : null}
            <p className="text-sm text-muted-foreground">
              {link.firstOpenedAt ? (
                <>
                  Opened by the client on{" "}
                  <time dateTime={link.firstOpenedAt}>
                    {fullDateTime(link.firstOpenedAt, zone)}
                  </time>
                </>
              ) : (
                "Not opened yet"
              )}
            </p>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-sm text-muted-foreground">No active link.</p>
            {a.link ? (
              <Button
                type="button"
                variant="outline"
                disabled={locked || actions.creatingLink}
                onClick={() => void actions.createLink(proforma)}
              >
                <HugeiconsIcon icon={Link01Icon} strokeWidth={2} data-icon="inline-start" />
                {actions.creatingLink ? "Making…" : "Create link"}
              </Button>
            ) : null}
          </div>
        )}
      </div>

      {paymentAvailable && link && proforma.state !== "PAID" && proforma.state !== "CANCELLED" ? (
        <div className="grid gap-1.5">
          <div className="flex flex-wrap items-center gap-3">
            <Switch
              id={`pay-${proforma.id}`}
              checked={switchOn}
              disabled={
                locked ||
                actions.updatingPayment ||
                !a.togglePayment ||
                !online.canPayAmount
              }
              onCheckedChange={(on) => void actions.setPayment(proforma, on)}
            />
            <Label htmlFor={`pay-${proforma.id}`}>Client can pay online</Label>
            {online.gateway === "TEST" ? (
              <Badge variant="outline">Test mode</Badge>
            ) : null}
          </div>
          {!online.canPayAmount ? (
            <p className="text-sm text-muted-foreground">
              This amount can&apos;t be paid online.
            </p>
          ) : null}
        </div>
      ) : null}

      {online.payments.length > 0 ? (
        <div className="grid gap-2">
          <h3 className="text-sm font-medium">Online payments</h3>
          <OnlinePaymentList payments={online.payments} word="proforma" />
        </div>
      ) : null}
    </section>
  );
}
