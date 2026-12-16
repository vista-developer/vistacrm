import Link from "next/link";
import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowLeft01Icon } from "@hugeicons/core-free-icons";

/**
 * "Back to <list>" link for record pages: a round icon circle plus the label, as one click target.
 * Pass the list's remembered URL (see `useListReturnUrl`) so the list returns as the user left it.
 * A real link, not `router.back()`.
 */
export function BackButton({ href, label }: { href: string; label: string }) {
  return (
    <Link
      href={href}
      aria-label={`Back to ${label}`}
      className="group/back inline-flex w-fit items-center gap-2 self-start rounded-full text-sm font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <span className="flex size-8 items-center justify-center rounded-full border bg-card text-foreground group-hover/back:bg-muted">
        <HugeiconsIcon
          icon={ArrowLeft01Icon}
          strokeWidth={2}
          aria-hidden
          className="size-4"
        />
      </span>
      {label}
    </Link>
  );
}
