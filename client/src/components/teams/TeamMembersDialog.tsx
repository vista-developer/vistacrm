"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Skeleton } from "@/components/ui/skeleton";
import { MemberPicker, type TeamMember } from "@/components/teams/MemberPicker";
import {
  useGetTeamQuery,
  useSetTeamMembersMutation,
} from "@/store/api/usersApi";
import { isApiError } from "@/lib/api-error";
import type { TeamDetail, TeamSummary } from "@/types";

export function TeamMembersDialog({
  team,
  onClose,
}: {
  team: TeamSummary;
  onClose: () => void;
}) {
  const { data, isLoading, isError, refetch } = useGetTeamQuery(team.id);
  const [saving, setSaving] = useState(false);

  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next && !saving) onClose();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Members of {team.name}</DialogTitle>
          <DialogDescription>
            Adding a user moves them out of their current team.
          </DialogDescription>
        </DialogHeader>
        {isLoading ? (
          <div
            aria-busy="true"
            aria-label="Loading members"
            className="flex flex-col gap-2"
          >
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        ) : isError || !data ? (
          <div className="flex flex-col gap-3">
            <Alert variant="destructive">
              <AlertDescription>Members could not be loaded.</AlertDescription>
            </Alert>
            <div>
              <Button variant="secondary" onClick={() => refetch()}>
                Retry
              </Button>
            </div>
          </div>
        ) : (
          <MembersForm
            team={data}
            onClose={onClose}
            onSavingChange={setSaving}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function MembersForm({
  team,
  onClose,
  onSavingChange,
}: {
  team: TeamDetail;
  onClose: () => void;
  onSavingChange: (saving: boolean) => void;
}) {
  const [setMembers, { isLoading }] = useSetTeamMembersMutation();
  const [members, setList] = useState<TeamMember[]>(
    team.members.map((m) => ({
      id: m.id,
      name: m.name,
      email: m.email,
      isActive: m.isActive,
      manageable: m.manageable,
      avatar: m.avatar,
    })),
  );
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setError(null);
    onSavingChange(true);
    try {
      await setMembers({
        id: team.id,
        userIds: members.map((m) => m.id),
      }).unwrap();
      toast.success("Team members updated");
      onSavingChange(false);
      onClose();
    } catch (err) {
      onSavingChange(false);
      if (
        isApiError(err) &&
        err.status === 404 &&
        /team not found/i.test(err.message)
      ) {
        toast.error("This team no longer exists.");
        onClose();
        return;
      }
      setError(
        isApiError(err) ? err.message : "Something went wrong. Try again.",
      );
    }
  }

  return (
    <>
      <div aria-live="polite">
        {error ? (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}
      </div>
      <Field>
        <FieldLabel htmlFor="team-members-add">Add members</FieldLabel>
        <MemberPicker
          id="team-members-add"
          members={members}
          onChange={setList}
          disabled={isLoading}
        />
      </Field>
      <DialogFooter>
        <Button
          type="button"
          variant="secondary"
          onClick={onClose}
          disabled={isLoading}
        >
          Cancel
        </Button>
        <Button type="button" onClick={save} disabled={isLoading}>
          {isLoading ? "Saving…" : "Save members"}
        </Button>
      </DialogFooter>
    </>
  );
}
