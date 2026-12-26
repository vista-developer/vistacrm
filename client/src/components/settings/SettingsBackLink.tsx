"use client";

import { usePathname } from "next/navigation";
import { BackButton } from "@/components/common/BackButton";
import { settingsBackTarget } from "@/lib/navigation";
import { useGetMeQuery } from "@/store/api/authApi";

/** The settings layout's back link. A real link, so unsaved-changes guards still see the click. */
export function SettingsBackLink() {
  const pathname = usePathname();
  const { data: me } = useGetMeQuery();
  const target = settingsBackTarget(me, pathname);
  if (!target) return null;

  return <BackButton href={target.href} label={target.label} showBackTo />;
}
