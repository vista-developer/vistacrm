"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { AccessDenied } from "@/components/auth/AccessDenied";
import { useGetMeQuery } from "@/store/api/authApi";
import { visibleSettingsItems } from "@/lib/navigation";

export default function SettingsPage() {
  const router = useRouter();
  const { data: me } = useGetMeQuery();
  const first = visibleSettingsItems(me)[0];

  useEffect(() => {
    if (first) router.replace(first.href);
  }, [first, router]);

  if (first) return null;
  return <AccessDenied />;
}
