"use client";

import { SidebarProvider } from "@/components/ui/sidebar";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AppHeader } from "@/components/layout/AppHeader";
import { AppSidebar } from "@/components/layout/AppSidebar";
import { MobileBottomNav } from "@/components/layout/MobileBottomNav";
import { MAIN_PADDING } from "@/lib/shell-padding";
import { SkipLink } from "@/components/layout/SkipLink";

export function AppShell({
  children,
  defaultOpen = true,
}: {
  children: React.ReactNode;
  defaultOpen?: boolean;
}) {
  return (
    <TooltipProvider>
      <SidebarProvider defaultOpen={defaultOpen}>
        <SkipLink />
        <AppSidebar />
        {/* SidebarInset renders a <main>; the shell owns the single main landmark below. */}
        <div className="relative flex min-w-0 w-full flex-1 flex-col bg-muted/40">
          <AppHeader />
          <main
            id="main"
            tabIndex={-1}
            className={`flex w-full flex-1 flex-col outline-none ${MAIN_PADDING}`}
          >
            <div className="flex w-full flex-1 flex-col gap-6">{children}</div>
          </main>
        </div>
        <MobileBottomNav />
      </SidebarProvider>
    </TooltipProvider>
  );
}
