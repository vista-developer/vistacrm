"use client";

import { AccessDenied } from "@/components/auth/AccessDenied";
import { SettingsCard } from "@/components/settings/SettingsCard";
import { visibleSettingsGroups } from "@/lib/navigation";
import { useGetMeQuery } from "@/store/api/authApi";

/** `/settings`: the grouped cards this person may open (UX only; each page has its own gate). */
export function SettingsOverview() {
  const { data: me } = useGetMeQuery();
  if (!me) return null;

  const groups = visibleSettingsGroups(me);
  if (groups.length === 0) return <AccessDenied />;

  return (
    <div className="flex flex-col gap-8">
      {groups.map((group) => {
        const headingId = `settings-group-${group.key}`;
        return (
          <section
            key={group.key}
            aria-labelledby={headingId}
            className="@container flex flex-col gap-3"
          >
            <h2 id={headingId} className="text-base font-semibold">
              {group.label}
            </h2>
            <ul className="grid gap-3 @xl:grid-cols-2 @4xl:grid-cols-3 @6xl:grid-cols-4">
              {group.items.map((item) => (
                <SettingsCard key={item.href} item={item} />
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
