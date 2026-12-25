import Link from "next/link";
import { PermissionGate } from "@/components/auth/PermissionGate";
import { PersonChip } from "@/components/common/PersonChip";
import { Detail } from "@/components/common/DetailFields";
import { ContentSurface } from "@/components/layout/ContentSurface";
import { formatMemberSince } from "@/components/profile/ProfileHeaderCard";
import type { MyProfile } from "@/types";

/** Role, team, reporting manager and member since, read-only. */
export function WorkInfoCard({ profile }: { profile: MyProfile }) {
  return (
    <ContentSurface className="flex flex-col gap-4">
      <div>
        <h2 className="text-base font-semibold">Work details</h2>
        <p className="text-sm text-muted-foreground">
          Ask an admin to change your name or email, or these details.
        </p>
      </div>
      <dl className="grid gap-4">
        <Detail label="Name">{profile.name}</Detail>
        <Detail label="Email">
          <span className="break-all">{profile.email}</span>
        </Detail>
        <Detail label="Role">{profile.role.name}</Detail>
        <Detail label="Team">
          {profile.team ? (
            profile.team.name
          ) : (
            <span className="text-muted-foreground">No team</span>
          )}
        </Detail>
        <Detail label="Reporting manager">
          {profile.reportingManager ? (
            <PersonChip person={profile.reportingManager} />
          ) : (
            <span className="text-muted-foreground">None</span>
          )}
        </Detail>
        <Detail label="Member since">
          {formatMemberSince(profile.memberSince)}
        </Detail>
      </dl>
      <PermissionGate module="USERS" action="edit">
        <Link
          href="/settings/users"
          className="text-sm font-medium text-primary underline-offset-4 hover:underline"
        >
          Manage people in Settings
        </Link>
      </PermissionGate>
    </ContentSurface>
  );
}
