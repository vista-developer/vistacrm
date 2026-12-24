"use client";

import { usePathname } from "next/navigation";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { BrandMark } from "@/components/layout/BrandMark";
import { NotificationBell } from "@/components/notifications/NotificationBell";
import { GlobalSearchButton } from "@/components/search/GlobalSearchButton";
import { ThemeToggle } from "@/components/layout/ThemeToggle";
import { UserMenu } from "@/components/layout/UserMenu";
import { getPageMeta } from "@/lib/navigation";

export function AppHeader() {
  const pathname = usePathname();
  const { title } = getPageMeta(pathname);

  return (
    <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center gap-3 border-b bg-background px-4 sm:px-6 lg:px-8">
      <SidebarTrigger
        className="hidden md:inline-flex"
        aria-label="Toggle sidebar"
      />
      <div className="md:hidden">
        <BrandMark />
      </div>
      <div className="flex min-w-0 flex-1 flex-col justify-center">
        <h1 className="truncate text-lg font-semibold leading-tight tracking-tight">
          {title}
        </h1>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <GlobalSearchButton />
        <NotificationBell />
        <ThemeToggle />
        <UserMenu />
      </div>
    </header>
  );
}
