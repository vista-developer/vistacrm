"use client";

import { Clock01Icon } from "@hugeicons/core-free-icons";
import Link from "next/link";
import { PublicNotice } from "@/components/public/PublicNotice";
import { Button } from "@/components/ui/button";

/**
 * Where Stripe still sends a client whose checkout was opened on a quotation before payments moved
 * to proformas (`/q/return`). It starts nothing and changes nothing: it says the payment is being
 * confirmed and goes back to `/q`, which asks the server. The link stays in this browser tab, so
 * the quotation opens without the link in the address. Deleted with migration B2.
 */
export function QuotationPaymentReturn() {
  return (
    <PublicNotice title="Your payment is being confirmed" icon={Clock01Icon}>
      <p className="text-muted-foreground">
        This can take a few minutes. You can close this page.
      </p>
      <Button render={<Link href="/q" />} nativeButton={false}>
        Back to the quotation
      </Button>
    </PublicNotice>
  );
}
