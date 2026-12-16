"use client";

import { useEffect, useState } from "react";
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
import { OptionSelect } from "@/components/common/OptionSelect";
import { UserCombobox } from "@/components/users/UserCombobox";
import {
  useCreateUserMutation,
  useListRoleOptionsQuery,
  useListTeamsQuery,
} from "@/store/api/usersApi";
import { applyApiError } from "@/lib/form-errors";
import type { UserOption } from "@/types";

const NO_TEAM = "none";

const createUserSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Name must be at least 2 characters")
    .max(120, "Name must be 120 characters or fewer"),
  email: z
    .string()
    .trim()
    .min(1, "Enter an email address")
    .max(254, "Email must be 254 characters or fewer")
    .pipe(z.email("Enter a valid email address")),
  companyRoleId: z.string().min(1, "Choose a role"),
  teamId: z.string(),
  reportingManager: z.custom<UserOption | null>(),
});

type CreateUserValues = z.infer<typeof createUserSchema>;

const EMPTY: CreateUserValues = {
  name: "",
  email: "",
  companyRoleId: "",
  teamId: NO_TEAM,
  reportingManager: null,
};

const FIELDS = [
  "name",
  "email",
  "companyRoleId",
  "teamId",
  "reportingManagerId",
] as const;

export function UserCreateDialog({ onClose }: { onClose: () => void }) {
  const [createUser, { isLoading }] = useCreateUserMutation();
  const {
    data: roleData,
    isLoading: rolesLoading,
    isError: rolesError,
  } = useListRoleOptionsQuery();
  const { data: teamData } = useListTeamsQuery({ limit: 100 }); // 100 is the API maximum
  const [formError, setFormError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    setError,
    setValue,
    control,
    formState: { errors },
  } = useForm<CreateUserValues>({
    resolver: zodResolver(createUserSchema),
    defaultValues: EMPTY,
  });

  const companyRoleId = useWatch({ control, name: "companyRoleId" });
  const teamId = useWatch({ control, name: "teamId" });
  const manager = useWatch({ control, name: "reportingManager" });

  // Preselect the company's default role once the options arrive.
  useEffect(() => {
    if (!roleData || companyRoleId) return;
    const preselected = roleData.items.find((r) => r.isDefault);
    if (preselected) setValue("companyRoleId", preselected.id);
  }, [roleData, companyRoleId, setValue]);

  const roleItems = (roleData?.items ?? []).map((r) => ({
    value: r.id,
    label: r.name,
  }));
  const teamItems = [
    { value: NO_TEAM, label: "No team" },
    ...(teamData?.items ?? []).map((t) => ({ value: t.id, label: t.name })),
  ];

  function close(next: boolean) {
    if (isLoading) return;
    if (!next) onClose();
  }

  async function onSubmit(values: CreateUserValues) {
    setFormError(null);
    try {
      const result = await createUser({
        name: values.name,
        email: values.email,
        companyRoleId: values.companyRoleId,
        teamId: values.teamId === NO_TEAM ? undefined : values.teamId,
        reportingManagerId: values.reportingManager?.id,
      }).unwrap();
      if (result.inviteEmailSent) {
        toast.success(`Invite sent to ${result.user.email}`);
      } else {
        toast.warning(
          "User created, but the invite email could not be sent. Use Resend invite.",
        );
      }
      onClose();
    } catch (err) {
      applyApiError<CreateUserValues>(err, {
        setError,
        setFormError,
        fieldMap: { reportingManagerId: "reportingManager" },
        fields: FIELDS,
        fieldFor: (e) => {
          const text = e.message.toLowerCase();
          if (e.status === 409) return "email";
          if (text.includes("reporting manager")) return "reportingManagerId";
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
          <DialogTitle>Add user</DialogTitle>
          <DialogDescription>
            The user is invited by email and chooses their own password.
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={handleSubmit(onSubmit)}
          noValidate
          aria-busy={isLoading}
        >
          <FieldGroup>
            <div aria-live="polite">
              {formError || rolesError ? (
                <Alert variant="destructive">
                  <AlertDescription>
                    {formError ??
                      "Roles could not be loaded. Close this dialog and try again."}
                  </AlertDescription>
                </Alert>
              ) : null}
            </div>
            <Field data-invalid={errors.name ? true : undefined}>
              <FieldLabel htmlFor="new-user-name">Name</FieldLabel>
              <Input
                id="new-user-name"
                autoComplete="off"
                aria-invalid={errors.name ? true : undefined}
                {...register("name")}
              />
              {errors.name ? (
                <FieldError role="alert">{errors.name.message}</FieldError>
              ) : null}
            </Field>
            <Field data-invalid={errors.email ? true : undefined}>
              <FieldLabel htmlFor="new-user-email">Email</FieldLabel>
              <Input
                id="new-user-email"
                type="email"
                autoComplete="off"
                aria-invalid={errors.email ? true : undefined}
                {...register("email")}
              />
              {errors.email ? (
                <FieldError role="alert">{errors.email.message}</FieldError>
              ) : null}
            </Field>
            <Field data-invalid={errors.companyRoleId ? true : undefined}>
              <FieldLabel htmlFor="new-user-role">Role</FieldLabel>
              <OptionSelect
                id="new-user-role"
                value={companyRoleId}
                options={roleItems}
                disabled={rolesLoading}
                invalid={Boolean(errors.companyRoleId)}
                onChange={(next) =>
                  setValue("companyRoleId", next, { shouldValidate: true })
                }
              />
              {errors.companyRoleId ? (
                <FieldError role="alert">
                  {errors.companyRoleId.message}
                </FieldError>
              ) : null}
            </Field>
            <Field data-invalid={errors.teamId ? true : undefined}>
              <FieldLabel htmlFor="new-user-team">Team (optional)</FieldLabel>
              <OptionSelect
                id="new-user-team"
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
              <FieldLabel htmlFor="new-user-manager">
                Reporting manager (optional)
              </FieldLabel>
              <UserCombobox
                id="new-user-manager"
                value={manager ?? null}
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
            <Button type="submit" disabled={isLoading || rolesLoading}>
              {isLoading ? "Saving…" : "Add user"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
