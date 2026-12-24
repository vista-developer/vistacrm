"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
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
  NAV_GROUP_LABEL,
  isNavItemActive,
  visibleNavItems,
  type NavItem,
} from "@/lib/navigation";

/**
 * Quiet rows: plain line icons in the muted sidebar colour. The active row (and hover) is a white pill on the grey sidebar
 * (sidebar-accent) with normal dark text at medium weight; only its icon turns brand blue.
 */
const ROW_CLASS =
  "h-10 gap-3.5 px-3.5 group-data-[collapsible=icon]:p-1.5! text-[0.9375rem] hover:bg-sidebar-accent/60 active:bg-sidebar-accent/60 data-active:bg-sidebar-accent data-active:font-medium data-active:text-sidebar-accent-foreground data-active:shadow-xs data-active:hover:bg-sidebar-accent";

/** Consecutive items with the same group form one section; a section renders only if it has visible items. */
function toSections(
  items: NavItem[],
): { key: string; label: string | null; items: NavItem[] }[] {
  const sections: { key: string; label: string | null; items: NavItem[] }[] =
    [];
  for (const item of items) {
    const last = sections[sections.length - 1];
    const label = item.group ? NAV_GROUP_LABEL[item.group] : null;
    if (last && last.label === label) {
      last.items.push(item);
    } else {
      sections.push({ key: item.href, label, items: [item] });
    }
  }
  return sections;
}

export function AppSidebar() {
  const pathname = usePathname();
  const { data: me } = useGetMeQuery();
  const { setOpenMobile } = useSidebar();
  const sections = toSections(visibleNavItems(me));

  return (
    <Sidebar collapsible="icon" variant="inset">
      <SidebarHeader className="px-1">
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
        <nav aria-label="Main">
          {sections.map((section) => (
            <SidebarGroup key={section.key} className="px-1">
              {section.label ? (
                <SidebarGroupLabel className="px-3.5">{section.label}</SidebarGroupLabel>
              ) : null}
              <SidebarGroupContent>
                <SidebarMenu className="gap-0.5">
                  {section.items.map((item) => {
                    const active = isNavItemActive(pathname, item.href);
                    return (
                      <SidebarMenuItem key={item.href}>
                        <SidebarMenuButton
                          isActive={active}
                          className={ROW_CLASS}
                          tooltip={item.label}
                          render={
                            <Link
                              href={item.href}
                              aria-current={active ? "page" : undefined}
                              onClick={() => setOpenMobile(false)}
                            />
                          }
                        >
                          <HugeiconsIcon
                            icon={item.icon}
                            strokeWidth={2}
                            aria-hidden="true"
                            className={cn(
                              "size-5!",
                              active
                                ? "text-sidebar-primary"
                                : "text-sidebar-foreground/60",
                            )}
                          />
                          <span>{item.label}</span>
                        </SidebarMenuButton>
                      </SidebarMenuItem>
                    );
                  })}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          ))}
        </nav>
      </SidebarContent>
      <SidebarRail />
    </Sidebar>
  );
}
