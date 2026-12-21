"use client";

import { HugeiconsIcon } from "@hugeicons/react";
import {
  Copy01Icon,
  Download04Icon,
  Link01Icon,
  MoreHorizontalIcon,
  Upload04Icon,
  ViewIcon,
} from "@hugeicons/core-free-icons";
import type { QuotationActions } from "@/components/quotations/useQuotationActions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { OnlinePaymentList } from "@/components/quotations/OnlinePaymentList";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useCompanyTimeZone } from "@/hooks/useCompanyTimeZone";
import { fullDateTime } from "@/lib/relative-time";
import type { QuotationDetail } from "@/types";

/**
 * The online link and signature of a sent or accepted quotation: copy, replace or turn off the
 * link, see whether the client opened it, and read who signed (online with name and IP address, or
 * a paper copy staff added). Buttons follow the server's `actions`; the link itself is null unless
 * the reader may send.
 */
export function QuotationOnlineSection({
  quotation,
  actions,
}: {
  quotation: QuotationDetail;
  actions: QuotationActions;
}) {
  const zone = useCompanyTimeZone();
  const { online } = quotation;
  const { link, signature, signedFile } = online;
  const a = quotation.actions;
  const when = (at: string) => fullDateTime(at, zone);
  const locked = quotation.sending;
  const canDownload = signature !== null || signedFile !== null;
  // Nothing about payment shows when the gateway is off, except payments already recorded.
  const paymentOn = online.gateway !== "OFF";
  const showPayment = (paymentOn && link !== null) || online.payments.length > 0;

  return (
    <section aria-label="Online link and signature" className="grid gap-5">
      <div className="grid gap-2">
        <h3 className="text-sm font-medium">Online link</h3>
        {!online.available ? (
          <p className="text-sm text-muted-foreground">
            {quotation.status === "SENT"
              ? "Revise it to send an online link."
              : "This version has no online link."}
          </p>
        ) : link ? (
          <div className="flex flex-wrap items-center gap-2">
            {link.url ? (
              <Button
                type="button"
                variant="outline"
                disabled={locked}
                onClick={() => void actions.copyLink(quotation)}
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
                    <DropdownMenuItem onClick={() => actions.replaceLink(quotation)}>
                      Make a new link
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      variant="destructive"
                      onClick={() => actions.turnOffLink(quotation)}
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
                  First opened{" "}
                  <time dateTime={link.firstOpenedAt}>{when(link.firstOpenedAt)}</time>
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
                onClick={() => void actions.createLink(quotation)}
              >
                <HugeiconsIcon icon={Link01Icon} strokeWidth={2} data-icon="inline-start" />
                {actions.creatingLink ? "Making…" : "Create link"}
              </Button>
            ) : null}
          </div>
        )}
      </div>

      <div className="grid gap-2">
        <h3 className="text-sm font-medium">Signature</h3>
        {signature ? (
          <div className="grid gap-0.5 text-sm">
            <p className="wrap-anywhere">
              Signed online by{" "}
              <span className="font-medium">{signature.name}</span>
              {signature.jobTitle ? `, ${signature.jobTitle}` : ""},{" "}
              <time dateTime={signature.signedAt}>{when(signature.signedAt)}</time>
            </p>
            {signature.ipAddress ? (
              <p className="text-muted-foreground">
                IP address {signature.ipAddress}
              </p>
            ) : null}
          </div>
        ) : signedFile ? (
          <p className="text-sm wrap-anywhere">
            Signed copy added by{" "}
            <span className="font-medium">{signedFile.uploadedBy.name}</span>,{" "}
            <time dateTime={signedFile.uploadedAt}>{when(signedFile.uploadedAt)}</time>
            <span className="block text-muted-foreground">{signedFile.fileName}</span>
          </p>
        ) : (
          <p className="text-sm text-muted-foreground">
            {quotation.status === "ACCEPTED"
              ? "No signed copy yet."
              : "Not signed yet."}
          </p>
        )}
        {canDownload || a.addSignedCopy ? (
          <div className="flex flex-wrap gap-2">
            {canDownload ? (
              <>
                <Button
                  type="button"
                  variant="outline"
                  disabled={actions.viewingSigned || actions.downloadingSigned}
                  onClick={() => void actions.viewSigned(quotation)}
                >
                  <HugeiconsIcon icon={ViewIcon} strokeWidth={2} data-icon="inline-start" />
                  {actions.viewingSigned ? "Opening…" : "View"}
                </Button>
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        aria-label="Download signed copy"
                        disabled={actions.downloadingSigned || actions.viewingSigned}
                        onClick={() => void actions.downloadSigned(quotation)}
                      />
                    }
                  >
                    <HugeiconsIcon icon={Download04Icon} strokeWidth={2} />
                  </TooltipTrigger>
                  <TooltipContent>Download signed copy</TooltipContent>
                </Tooltip>
              </>
            ) : null}
            {a.addSignedCopy ? (
              <Button
                type="button"
                variant="outline"
                onClick={() => actions.addSignedCopy(quotation)}
              >
                <HugeiconsIcon icon={Upload04Icon} strokeWidth={2} data-icon="inline-start" />
                {signedFile ? "Replace signed copy" : "Add signed copy"}
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>

      {showPayment ? (
        <div className="grid gap-2">
          <h3 className="text-sm font-medium">Online payment</h3>
          {paymentOn && link && a.togglePayment ? (
            <div className="flex flex-wrap items-center gap-3">
              <Switch
                id={`pay-${quotation.id}`}
                checked={link.allowPayment}
                disabled={locked || actions.updatingPayment}
                onCheckedChange={(on) => void actions.setPayment(quotation, on)}
              />
              <Label htmlFor={`pay-${quotation.id}`}>Client can pay online</Label>
              {online.gateway === "TEST" ? (
                <Badge variant="outline">Test mode</Badge>
              ) : null}
            </div>
          ) : null}
          <OnlinePaymentList payments={online.payments} />
        </div>
      ) : null}
    </section>
  );
}
