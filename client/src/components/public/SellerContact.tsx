import { HugeiconsIcon } from "@hugeicons/react";
import { Call02Icon, Mail01Icon } from "@hugeicons/core-free-icons";
import { dialable } from "@/lib/public-quotation";
import type { PublicSeller } from "@/types";

/** The firm's email and phone as plain links; the customer's way to ask a question. */
export function SellerContact({ seller }: { seller: PublicSeller }) {
  if (!seller.email && !seller.phone) return null;
  return (
    <ul className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
      {seller.email ? (
        <li>
          <a
            href={`mailto:${encodeURI(seller.email)}`}
            className="inline-flex min-h-8 items-center gap-1.5 font-medium underline-offset-4 hover:underline"
          >
            <HugeiconsIcon icon={Mail01Icon} strokeWidth={2} aria-hidden className="size-4" />
            {seller.email}
          </a>
        </li>
      ) : null}
      {seller.phone ? (
        <li>
          <a
            href={`tel:${dialable(seller.phone)}`}
            className="inline-flex min-h-8 items-center gap-1.5 font-medium underline-offset-4 hover:underline"
          >
            <HugeiconsIcon icon={Call02Icon} strokeWidth={2} aria-hidden className="size-4" />
            {seller.phone}
          </a>
        </li>
      ) : null}
    </ul>
  );
}
