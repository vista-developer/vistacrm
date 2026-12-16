import { HugeiconsIcon } from "@hugeicons/react";
import { ShieldCheckIcon } from "@hugeicons/core-free-icons";

export function BrandMark() {
  return (
    <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground">
      <HugeiconsIcon
        icon={ShieldCheckIcon}
        className="size-5"
        aria-hidden="true"
      />
    </span>
  );
}
