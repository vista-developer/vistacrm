"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { HugeiconsIcon } from "@hugeicons/react";
import { useGetMeQuery } from "@/store/api/authApi";
import { isNavItemActive, visibleSettingsItems } from "@/lib/navigation";
import { cn } from "@/lib/utils";

/** URL-driven link tabs for Settings sub-pages. Items come from visibleSettingsItems (UX only). */
export function SettingsTabs() {
  const pathname = usePathname();
  const { data: me } = useGetMeQuery();
  const items = visibleSettingsItems(me);
  if (items.length === 0) return null;

  return (
    <nav aria-label="Settings sections" className="border-b">
      <ul className="-mb-px flex gap-1 overflow-x-auto">
        {items.map((item) => {
          const active = isNavItemActive(pathname, item.href);
          return (
            <li key={item.href} className="shrink-0">
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex items-center gap-2 border-b-2 px-4 py-3 text-sm transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                  active
                    ? "border-primary font-medium text-foreground"
                    : "border-transparent text-muted-foreground hover:text-foreground",
                )}
              >
                <HugeiconsIcon
                  icon={item.icon}
                  className="size-4"
                  strokeWidth={2}
                  aria-hidden="true"
                />
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
