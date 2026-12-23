"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { HugeiconsIcon } from "@hugeicons/react";
import { Menu01Icon } from "@hugeicons/core-free-icons";
import { useSidebar } from "@/components/ui/sidebar";
import { useGetMeQuery } from "@/store/api/authApi";
import { isNavItemActive, visibleNavItems } from "@/lib/navigation";
import { cn } from "@/lib/utils";

const slotClass =
  "flex min-h-14 flex-1 flex-col items-center justify-center gap-1 rounded-md px-1 text-[0.8125rem] whitespace-nowrap transition-colors hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 outline-none";

export function MobileBottomNav() {
  const pathname = usePathname();
  const { data: me } = useGetMeQuery();
  const { setOpenMobile, openMobile } = useSidebar();
  const items = visibleNavItems(me).filter((item) => item.mobilePrimary);

  return (
    <nav
      aria-label="Primary"
      className="fixed inset-x-0 bottom-0 z-20 flex border-t bg-background px-2 pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      {items.map((item) => {
        const active = isNavItemActive(pathname, item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              slotClass,
              active
                ? "font-medium text-sidebar-primary"
                : "text-muted-foreground",
            )}
          >
            <HugeiconsIcon
              icon={item.icon}
              className="size-5"
              strokeWidth={2}
              aria-hidden="true"
            />
            {item.label}
          </Link>
        );
      })}
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={openMobile}
        onClick={() => setOpenMobile(true)}
        className={cn(slotClass, "text-muted-foreground")}
      >
        <HugeiconsIcon
          icon={Menu01Icon}
          className="size-5"
          strokeWidth={2}
          aria-hidden="true"
        />
        Menu
      </button>
    </nav>
  );
}
