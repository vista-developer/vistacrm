import { useId } from "react";
import Link from "next/link";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  Card,
  CardContent,
  CardDescription,
  CardTitle,
} from "@/components/ui/card";
import type { SettingsItem } from "@/lib/navigation";

/** One overview card: the whole card is a single link to a settings page. */
export function SettingsCard({ item }: { item: SettingsItem }) {
  const titleId = useId();
  const descriptionId = useId();

  return (
    <li>
      <Link
        href={item.href}
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        className="group/settings-card block h-full rounded-2xl outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <Card
          size="sm"
          className="h-full transition-shadow group-hover/settings-card:ring-foreground/25"
        >
          <CardContent className="flex items-start gap-3">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted">
              <HugeiconsIcon
                icon={item.icon}
                strokeWidth={2}
                aria-hidden
                className="size-5"
              />
            </span>
            <div className="flex min-w-0 flex-col gap-1 break-words">
              <CardTitle id={titleId}>{item.label}</CardTitle>
              <CardDescription id={descriptionId}>
                {item.description}
              </CardDescription>
            </div>
          </CardContent>
        </Card>
      </Link>
    </li>
  );
}
