"use client";

import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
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
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { useGetMeQuery } from "@/store/api/authApi";
import { OptionSelect } from "@/components/common/OptionSelect";
import { UserCombobox } from "@/components/users/UserCombobox";
import {
  useListRoleOptionsQuery,
  useListTeamsQuery,
  useUpdateUserAssignmentMutation,
} from "@/store/api/usersApi";
import { isApiError } from "@/lib/api-error";
import { applyApiError } from "@/lib/form-errors";
import type {
  UpdateUserAssignmentRequest,
  UserOption,
  UserSummary,
} from "@/types";

const NO_TEAM = "none";

type AssignmentValues = {
  companyRoleId: string;
  teamId: string;
  reportingManager: UserOption | null;
};

export function UserAssignmentDialog({
  user,
  onClose,
}: {
  user: UserSummary;
  onClose: () => void;
}) {
  const [updateAssignment, { isLoading }] = useUpdateUserAssignmentMutation();
  const { data: roleData, isLoading: rolesLoading } = useListRoleOptionsQuery();
  const { data: teamData } = useListTeamsQuery({ limit: 100 }); // 100 is the API maximum
  const { data: me } = useGetMeQuery();
  const isSelf = me?.user.id === user.id;
  const [formError, setFormError] = useState<string | null>(null);

  const initial: AssignmentValues = {
    companyRoleId: user.role.id,
    teamId: user.team?.id ?? NO_TEAM,
    reportingManager: user.reportingManager
      ? {
          id: user.reportingManager.id,
          name: user.reportingManager.name,
          email: "",
        }
      : null,
  };

  const {
    handleSubmit,
    setError,
    setValue,
    control,
    formState: { errors },
  } = useForm<AssignmentValues>({ defaultValues: initial });

  const companyRoleId = useWatch({ control, name: "companyRoleId" });
  const teamId = useWatch({ control, name: "teamId" });
  const manager = useWatch({ control, name: "reportingManager" });

  const roleItems = (roleData?.items ?? []).map((r) => ({
    value: r.id,
    label: r.name,
  }));
  if (!roleItems.some((r) => r.value === user.role.id)) {
    roleItems.unshift({ value: user.role.id, label: user.role.name });
  }
  const teamItems = [
    { value: NO_TEAM, label: "No team" },
    ...(teamData?.items ?? []).map((t) => ({ value: t.id, label: t.name })),
  ];
  if (user.team && !teamItems.some((t) => t.value === user.team?.id)) {
    teamItems.push({ value: user.team.id, label: user.team.name });
  }

  const changed: UpdateUserAssignmentRequest = {};
  if (companyRoleId !== initial.companyRoleId)
    changed.companyRoleId = companyRoleId;
  if (teamId !== initial.teamId)
    changed.teamId = teamId === NO_TEAM ? null : teamId;
  if ((manager?.id ?? null) !== (initial.reportingManager?.id ?? null)) {
    changed.reportingManagerId = manager?.id ?? null;
  }
  const isDirty = Object.keys(changed).length > 0;

  function close(next: boolean) {
    if (isLoading) return;
    if (!next) onClose();
  }

  async function onSubmit() {
    setFormError(null);
    if (!isDirty) return;
    try {
      await updateAssignment({ id: user.id, ...changed }).unwrap();
      toast.success("Assignment updated");
      onClose();
    } catch (err) {
      if (
        isApiError(err) &&
        err.status === 404 &&
        /no longer|user not found/i.test(err.message)
      ) {
        toast.error("This user no longer exists.");
        onClose();
        return;
      }
      applyApiError<AssignmentValues>(err, {
        setError,
        setFormError,
        fields: ["companyRoleId", "teamId", "reportingManagerId"],
        fieldMap: { reportingManagerId: "reportingManager" },
        fieldFor: (e) => {
          const text = e.message.toLowerCase();
          if (text.includes("last") || text.includes("at least one"))
            return null;
          if (
            text.includes("reporting") ||
            text.includes("loop") ||
            text.includes("report to")
          ) {
            return "reportingManagerId";
          }
          if (text.includes("role")) return "companyRoleId";
          if (text.includes("team")) return "teamId";
          return null;
        },
      });
    }
  }

  return (
    <Dialog open onOpenChange={close}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Change role &amp; team</DialogTitle>
          <DialogDescription>
            Changes for {user.name} apply on their next request.
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={handleSubmit(onSubmit)}
          noValidate
          aria-busy={isLoading}
        >
          <FieldGroup>
            <div aria-live="polite">
              {formError ? (
                <Alert variant="destructive">
                  <AlertDescription>{formError}</AlertDescription>
                </Alert>
              ) : null}
            </div>
            <Field data-invalid={errors.companyRoleId ? true : undefined}>
              <FieldLabel htmlFor="assign-user-role">Role</FieldLabel>
              <OptionSelect
                id="assign-user-role"
                value={companyRoleId}
                options={roleItems}
                disabled={rolesLoading || isSelf}
                invalid={Boolean(errors.companyRoleId)}
                onChange={(next) => setValue("companyRoleId", next)}
              />
              {isSelf ? (
                <FieldDescription>
                  You can&apos;t change your own role.
                </FieldDescription>
              ) : null}
              {errors.companyRoleId ? (
                <FieldError role="alert">
                  {errors.companyRoleId.message}
                </FieldError>
              ) : null}
            </Field>
            <Field data-invalid={errors.teamId ? true : undefined}>
              <FieldLabel htmlFor="assign-user-team">Team</FieldLabel>
              <OptionSelect
                id="assign-user-team"
                value={teamId}
                options={teamItems}
                invalid={Boolean(errors.teamId)}
                onChange={(next) => setValue("teamId", next)}
              />
              {errors.teamId ? (
                <FieldError role="alert">{errors.teamId.message}</FieldError>
              ) : null}
            </Field>
            <Field data-invalid={errors.reportingManager ? true : undefined}>
              <FieldLabel htmlFor="assign-user-manager">
                Reporting manager
              </FieldLabel>
              <UserCombobox
                id="assign-user-manager"
                value={manager ?? null}
                excludeIds={[user.id]}
                invalid={Boolean(errors.reportingManager)}
                onChange={(next) => setValue("reportingManager", next)}
              />
              {errors.reportingManager ? (
                <FieldError role="alert">
                  {errors.reportingManager.message}
                </FieldError>
              ) : null}
            </Field>
          </FieldGroup>
          <DialogFooter className="mt-6">
            <Button
              type="button"
              variant="secondary"
              onClick={() => close(false)}
              disabled={isLoading}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={isLoading || !isDirty}>
              {isLoading ? "Saving…" : "Save changes"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
