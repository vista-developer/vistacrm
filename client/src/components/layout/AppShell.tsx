"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { SidebarProvider } from "@/components/ui/sidebar";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AppHeader } from "@/components/layout/AppHeader";
import { AppSidebar } from "@/components/layout/AppSidebar";
import { MobileBottomNav } from "@/components/layout/MobileBottomNav";
import { LiveNotifications } from "@/components/notifications/LiveNotifications";
import { MAIN_PADDING } from "@/lib/shell-padding";
import { SkipLink } from "@/components/layout/SkipLink";

export function AppShell({
  children,
  defaultOpen = true,
}: {
  children: React.ReactNode;
  defaultOpen?: boolean;
}) {
  const pathname = usePathname();
  const panelRef = useRef<HTMLDivElement>(null);
  // From md up the panel is the scroller, not the window, so a new page starts at its top.
  useEffect(() => {
    panelRef.current?.scrollTo({ top: 0 });
  }, [pathname]);

  return (
    <TooltipProvider>
      <LiveNotifications>
      {/* A narrower icon rail: 2.5rem instead of the 3rem default; the groups and header use 4 px side padding when collapsed so the 32 px buttons still fit. */}
      <SidebarProvider
        defaultOpen={defaultOpen}
        style={{ "--sidebar-width-icon": "2.5rem" } as React.CSSProperties}
      >
        <SkipLink />
        <AppSidebar />
        {/*
          From md up the content is one rounded panel on the sidebar's shell colour (the sidebar is
          the inset variant, so it has no border and shares that colour). The panel is a fixed-height
          scroller so its corners stay in view; the header sticks to its top. Below md nothing
          changes: full width and the window scrolls. SidebarInset renders a <main>; the shell owns
          the single main landmark below, so these are its inset classes on a div.
        */}
        <div
          ref={panelRef}
          className="relative flex min-w-0 w-full flex-1 flex-col bg-background md:m-2 md:ms-0 md:h-[calc(100svh-1rem)] md:flex-1 md:overflow-y-auto md:rounded-2xl md:border md:border-border md:shadow-sm"
        >
          <AppHeader />
          <main
            id="main"
            tabIndex={-1}
            className={`flex w-full flex-1 flex-col bg-muted/40 outline-none ${MAIN_PADDING}`}
          >
            <div className="flex w-full flex-1 flex-col gap-6">{children}</div>
          </main>
        </div>
        <MobileBottomNav />
      </SidebarProvider>
      </LiveNotifications>
    </TooltipProvider>
  );
}
