import type { ReactNode } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { InformationCircleIcon } from "@hugeicons/core-free-icons";

type HugeIcon = typeof InformationCircleIcon;

/** A full-width message for a link that cannot be used or a page that cannot load. */
export function PublicNotice({
  title,
  icon = InformationCircleIcon,
  children,
}: {
  title: string;
  icon?: HugeIcon;
  children?: ReactNode;
}) {
  return (
    <section
      role="status"
      className="grid justify-items-start gap-3 rounded-2xl bg-card p-6 text-card-foreground ring-1 ring-foreground/10 sm:p-8"
    >
      <HugeiconsIcon
        icon={icon}
        strokeWidth={2}
        aria-hidden
        className="size-7 text-muted-foreground"
      />
      <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
      {children}
    </section>
  );
}
