import { UserAvatar } from "@/components/common/UserAvatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ContentSurface } from "@/components/layout/ContentSurface";
import type { MyProfile } from "@/types";

export function formatMemberSince(iso: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    month: "long",
    year: "numeric",
  }).format(new Date(iso));
}

/** The top of `/profile`: big picture, name, email, role, team and since when. */
export function ProfileHeaderCard({
  profile,
  isSuperAdmin,
}: {
  profile: MyProfile;
  isSuperAdmin: boolean;
}) {
  return (
    <ContentSurface className="flex flex-col gap-4 sm:flex-row sm:items-center sm:gap-6">
      <UserAvatar person={profile} size="xl" />
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <h2 className="truncate text-xl font-semibold">{profile.name}</h2>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
          <span className="truncate">{profile.email}</span>
          {isSuperAdmin ? (
            <Badge>Super Admin</Badge>
          ) : (
            <Badge variant="secondary">{profile.role.name}</Badge>
          )}
          <span>{profile.team ? profile.team.name : "No team"}</span>
          <span>Member since {formatMemberSince(profile.memberSince)}</span>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" render={<a href="#picture" />}>
          Change picture
        </Button>
        <Button variant="outline" render={<a href="#signature" />}>
          Edit signature
        </Button>
      </div>
    </ContentSurface>
  );
}
