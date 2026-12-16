"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from "@/components/ui/sidebar";
import { BrandMark } from "@/components/layout/BrandMark";
import { useGetMeQuery } from "@/store/api/authApi";
import { cn } from "@/lib/utils";
import {
  NAV_TONE_CLASS,
  isNavItemActive,
  visibleNavItems,
} from "@/lib/navigation";

/**
 * Active row: a light tint of the item's own icon colour (`NAV_TONE_CLASS[tone].row`), kept on hover
 * and press, with semibold text. Items without a tone get a neutral muted row. Collapsed, the solid
 * icon box is the signal, so the row tint is removed to avoid a fringe around the box corners.
 */
const ROW_ACTIVE_BASE = [
  "data-active:font-semibold!",
  "group-data-[collapsible=icon]:data-active:bg-transparent! group-data-[collapsible=icon]:data-active:hover:bg-transparent! group-data-[collapsible=icon]:data-active:active:bg-transparent!",
].join(" ");

const ROW_ACTIVE_NEUTRAL =
  "data-active:bg-muted! data-active:hover:bg-muted! data-active:active:bg-muted! data-active:text-foreground! data-active:hover:text-foreground! data-active:active:text-foreground!";

export function AppSidebar() {
  const pathname = usePathname();
  const { data: me } = useGetMeQuery();
  const { setOpenMobile } = useSidebar();
  const items = visibleNavItems(me);

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <div className="flex items-center gap-3 px-1 py-1 group-data-[collapsible=icon]:px-0">
          <BrandMark />
          <div className="grid min-w-0 flex-1 leading-tight group-data-[collapsible=icon]:hidden">
            <span className="truncate text-sm font-semibold">Vista CRM</span>
            {me ? (
              <span className="truncate text-xs text-muted-foreground">
                {me.company.name}
              </span>
            ) : null}
          </div>
        </div>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <nav aria-label="Main">
              <SidebarMenu className="gap-1.5">
                {items.map((item) => {
                  const active = isNavItemActive(pathname, item.href);
                  return (
                    <SidebarMenuItem key={item.href}>
                      <SidebarMenuButton
                        isActive={active}
                        className={cn(
                          "h-11 gap-3 px-1 py-0 group-data-[collapsible=icon]:p-0!",
                          ROW_ACTIVE_BASE,
                          item.tone
                            ? NAV_TONE_CLASS[item.tone].row
                            : ROW_ACTIVE_NEUTRAL,
                        )}
                        tooltip={item.label}
                        render={
                          <Link
                            href={item.href}
                            aria-current={active ? "page" : undefined}
                            onClick={() => setOpenMobile(false)}
                          />
                        }
                      >
                        <span
                          className={cn(
                            "flex size-8 shrink-0 items-center justify-center rounded-lg",
                            item.tone
                              ? NAV_TONE_CLASS[item.tone][
                                  active ? "solid" : "soft"
                                ]
                              : active
                                ? "bg-foreground text-sidebar"
                                : "bg-muted text-foreground",
                          )}
                        >
                          <HugeiconsIcon
                            icon={item.icon}
                            strokeWidth={2}
                            aria-hidden="true"
                            className="size-5!"
                          />
                        </span>
                        <span>{item.label}</span>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  );
                })}
              </SidebarMenu>
            </nav>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarRail />
    </Sidebar>
  );
}
