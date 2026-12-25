"use client";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { initials } from "@/lib/initials";
import { cn } from "@/lib/utils";
import { useUserAvatarContentQuery } from "@/store/api/usersApi";
import type { AvatarRef } from "@/types";

/**
 * A person's round picture, or their initials when there is none or it cannot be loaded. `xl`
 * only sets the size of the shadcn root (profile header). `decorative` hides it from screen
 * readers when the name is shown next to it.
 */
export function UserAvatar({
  person,
  size = "default",
  decorative = false,
  className,
}: {
  person: { name: string; avatar?: AvatarRef | null };
  size?: "sm" | "default" | "lg" | "xl";
  decorative?: boolean;
  className?: string;
}) {
  const avatarId = person.avatar?.id;
  const { currentData: url } = useUserAvatarContentQuery(avatarId ?? "", {
    skip: !avatarId,
  });
  return (
    <Avatar
      size={size === "xl" ? "lg" : size}
      className={cn(size === "xl" && "size-24", className)}
      aria-hidden={decorative ? true : undefined}
    >
      {url ? (
        <AvatarImage src={url} alt={decorative ? "" : person.name} />
      ) : null}
      <AvatarFallback
        className={cn(size === "xl" && "text-2xl font-medium")}
        aria-label={decorative ? undefined : person.name}
      >
        {initials(person.name)}
      </AvatarFallback>
    </Avatar>
  );
}
