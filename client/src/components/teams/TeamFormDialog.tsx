"use client";

import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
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
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { MemberPicker, type TeamMember } from "@/components/teams/MemberPicker";
import { UserCombobox } from "@/components/users/UserCombobox";
import {
  useCreateTeamMutation,
  useUpdateTeamMutation,
} from "@/store/api/usersApi";
import { isApiError } from "@/lib/api-error";
import { applyApiError } from "@/lib/form-errors";
import type { TeamSummary, UserOption } from "@/types";

const teamSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, "Name must be at least 2 characters")
      .max(80, "Name must be 80 characters or fewer"),
    manager: z.custom<UserOption | null>(),
  })
  .superRefine((values, ctx) => {
    if (!values.manager) {
      ctx.addIssue({
        code: "custom",
        path: ["manager"],
        message: "Choose a team manager",
      });
    }
  });

type TeamValues = z.infer<typeof teamSchema>;

/** Create when `team` is omitted, otherwise rename / change manager. */
export function TeamFormDialog({
  team,
  onClose,
}: {
  team?: TeamSummary;
  onClose: () => void;
}) {
  const [createTeam, { isLoading: creating }] = useCreateTeamMutation();
  const [updateTeam, { isLoading: updating }] = useUpdateTeamMutation();
  const isLoading = creating || updating;
  const [formError, setFormError] = useState<string | null>(null);
  const [members, setMembers] = useState<TeamMember[]>([]);

  const initialManager: UserOption | null = team
    ? { id: team.manager.id, name: team.manager.name, email: "" }
    : null;

  const {
    register,
    handleSubmit,
    setError,
    setValue,
    control,
    formState: { errors, isDirty },
  } = useForm<TeamValues>({
    resolver: zodResolver(teamSchema),
    defaultValues: { name: team?.name ?? "", manager: initialManager },
  });
  const manager = useWatch({ control, name: "manager" });

  function close(next: boolean) {
    if (isLoading) return;
    if (!next) onClose();
  }

  async function onSubmit(values: TeamValues) {
    setFormError(null);
    const managerId = values.manager?.id;
    if (!managerId) return;
    try {
      if (team) {
        const body: { name?: string; managerId?: string } = {};
        if (values.name !== team.name) body.name = values.name;
        if (managerId !== team.manager.id) body.managerId = managerId;
        if (!body.name && !body.managerId) {
          onClose();
          return;
        }
        await updateTeam({ id: team.id, ...body }).unwrap();
        toast.success("Team updated");
      } else {
        await createTeam({
          name: values.name,
          managerId,
          memberIds: members.length > 0 ? members.map((m) => m.id) : undefined,
        }).unwrap();
        toast.success("Team created");
      }
      onClose();
    } catch (err) {
      if (
        isApiError(err) &&
        err.status === 404 &&
        /team not found/i.test(err.message)
      ) {
        toast.error("This team no longer exists.");
        onClose();
        return;
      }
      applyApiError<TeamValues>(err, {
        setError,
        setFormError,
        fields: ["name", "managerId"],
        fieldMap: { managerId: "manager" },
        fieldFor: (e) => {
          if (e.status === 409) return "name";
          if (/manager/i.test(e.message)) return "managerId";
          return null;
        },
      });
    }
  }

  return (
    <Dialog open onOpenChange={close}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{team ? "Edit team" : "Add team"}</DialogTitle>
          <DialogDescription>
            The team manager can see the records of everyone on the team.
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
            <Field data-invalid={errors.name ? true : undefined}>
              <FieldLabel htmlFor="team-name">Name</FieldLabel>
              <Input
                id="team-name"
                aria-invalid={errors.name ? true : undefined}
                {...register("name")}
              />
              {errors.name ? (
                <FieldError role="alert">{errors.name.message}</FieldError>
              ) : null}
            </Field>
            <Field data-invalid={errors.manager ? true : undefined}>
              <FieldLabel htmlFor="team-manager">Team manager</FieldLabel>
              <UserCombobox
                id="team-manager"
                value={manager ?? null}
                invalid={Boolean(errors.manager)}
                onChange={(next) =>
                  setValue("manager", next, {
                    shouldDirty: true,
                    shouldValidate: true,
                  })
                }
              />
              {errors.manager ? (
                <FieldError role="alert">{errors.manager.message}</FieldError>
              ) : null}
            </Field>
            {team ? null : (
              <Field>
                <FieldLabel htmlFor="team-members">
                  Members (optional)
                </FieldLabel>
                <MemberPicker
                  id="team-members"
                  members={members}
                  onChange={setMembers}
                  disabled={isLoading}
                />
              </Field>
            )}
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
            <Button
              type="submit"
              disabled={isLoading || (Boolean(team) && !isDirty)}
            >
              {isLoading ? "Saving…" : team ? "Save changes" : "Add team"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
