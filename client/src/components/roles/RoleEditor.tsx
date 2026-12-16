"use client";

import { useEffect, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  Delete02Icon,
  FloppyDiskIcon,
  StarIcon,
} from "@hugeicons/core-free-icons";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { DeleteRoleDialog } from "@/components/roles/DeleteRoleDialog";
import { PermissionMatrixTable } from "@/components/roles/PermissionMatrixTable";
import {
  useGetRoleQuery,
  useMakeDefaultRoleMutation,
  useUpdateRoleMutation,
} from "@/store/api/rolesApi";
import { isApiError } from "@/lib/api-error";
import {
  PERMISSION_MODULES,
  normalizePermissions,
} from "@/lib/permission-modules";
import type { RoleDetail, RolePermissionEntry } from "@/types";

const roleFormSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Name must be at least 2 characters")
    .max(80, "Name must be 80 characters or fewer"),
  description: z
    .string()
    .max(300, "Description must be 300 characters or fewer"),
  permissions: z
    .array(z.custom<RolePermissionEntry>())
    .length(PERMISSION_MODULES.length),
});

type RoleFormValues = z.infer<typeof roleFormSchema>;

function toFormValues(role: RoleDetail): RoleFormValues {
  return {
    name: role.name,
    description: role.description ?? "",
    permissions: normalizePermissions(role.permissions),
  };
}

export function RoleEditor({
  roleId,
  onDirtyChange,
  onDeleted,
  onMissing,
}: {
  roleId: string;
  onDirtyChange: (dirty: boolean) => void;
  onDeleted: () => void;
  onMissing: () => void;
}) {
  const {
    currentData: role,
    error,
    refetch,
    isFetching,
  } = useGetRoleQuery(roleId);
  const isLoading = !role && !error;
  const notFound = isApiError(error) && error.status === 404;

  useEffect(() => {
    if (notFound) onMissing();
  }, [notFound, onMissing]);

  if (isLoading) {
    return (
      <div
        aria-busy="true"
        aria-label="Loading role"
        className="flex flex-col gap-4"
      >
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-96 w-full" />
      </div>
    );
  }

  if (notFound) {
    return (
      <Alert>
        <AlertDescription>This role no longer exists.</AlertDescription>
      </Alert>
    );
  }

  if (error || !role) {
    return (
      <div className="flex flex-col gap-3">
        <Alert variant="destructive">
          <AlertTitle>Role could not be loaded</AlertTitle>
          <AlertDescription>
            {isApiError(error)
              ? error.message
              : "Something went wrong. Try again."}
          </AlertDescription>
        </Alert>
        <div>
          <Button
            variant="secondary"
            onClick={() => refetch()}
            disabled={isFetching}
          >
            Retry
          </Button>
        </div>
      </div>
    );
  }

  return (
    <RoleForm
      key={role.id}
      role={role}
      onDirtyChange={onDirtyChange}
      onDeleted={onDeleted}
    />
  );
}

function RoleForm({
  role,
  onDirtyChange,
  onDeleted,
}: {
  role: RoleDetail;
  onDirtyChange: (dirty: boolean) => void;
  onDeleted: () => void;
}) {
  const [updateRole, { isLoading: isSaving }] = useUpdateRoleMutation();
  const [makeDefault, { isLoading: isMakingDefault }] =
    useMakeDefaultRoleMutation();
  const [formError, setFormError] = useState<string | null>(null);
  const [matrixErrors, setMatrixErrors] = useState<string[]>([]);
  const [deleteOpen, setDeleteOpen] = useState(false);

  const {
    register,
    handleSubmit,
    setError,
    setValue,
    reset,
    control,
    formState: { errors, isDirty },
  } = useForm<RoleFormValues>({
    resolver: zodResolver(roleFormSchema),
    defaultValues: toFormValues(role),
  });

  const permissions = useWatch({ control, name: "permissions" });

  useEffect(() => {
    onDirtyChange(isDirty);
  }, [isDirty, onDirtyChange]);

  useEffect(() => () => onDirtyChange(false), [onDirtyChange]);

  async function onSubmit(values: RoleFormValues) {
    setFormError(null);
    setMatrixErrors([]);
    try {
      const saved = await updateRole({
        id: role.id,
        name: values.name,
        description: values.description.trim() || undefined,
        permissions: values.permissions,
      }).unwrap();
      reset(toFormValues(saved));
      toast.success("Role saved");
    } catch (err) {
      if (!isApiError(err)) {
        setFormError("Something went wrong. Try again.");
        return;
      }
      let placed = false;
      const matrix: string[] = [];
      for (const [field, messages] of Object.entries(err.fieldErrors ?? {})) {
        if (field === "name" || field === "description") {
          setError(field, { message: messages.join(". ") });
          placed = true;
        } else if (field.startsWith("permissions")) {
          matrix.push(...messages);
          placed = true;
        }
      }
      if (err.status === 409) {
        setError("name", { message: err.message });
        placed = true;
      }
      setMatrixErrors(matrix);
      if (!placed) setFormError(err.message);
    }
  }

  async function onMakeDefault() {
    setFormError(null);
    try {
      await makeDefault(role.id).unwrap();
      toast.success(`${role.name} is now the default role`);
    } catch (err) {
      setFormError(
        isApiError(err) ? err.message : "Something went wrong. Try again.",
      );
    }
  }

  const busy = isSaving || isMakingDefault;

  return (
    <form
      onSubmit={handleSubmit(onSubmit)}
      noValidate
      className="flex flex-col gap-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-lg font-semibold">{role.name}</h2>
          {role.isSystem ? <Badge variant="outline">Built in</Badge> : null}
          {role.isDefault ? <Badge variant="outline">Default</Badge> : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {!role.isDefault ? (
            <Button
              type="button"
              variant="outline"
              onClick={onMakeDefault}
              disabled={busy}
            >
              <HugeiconsIcon
                icon={StarIcon}
                strokeWidth={2}
                data-icon="inline-start"
              />
              {isMakingDefault ? "Saving…" : "Make default"}
            </Button>
          ) : null}
          {role.deletable ? (
            <Button
              type="button"
              variant="outline"
              className="text-destructive"
              onClick={() => setDeleteOpen(true)}
              disabled={busy}
            >
              <HugeiconsIcon
                icon={Delete02Icon}
                strokeWidth={2}
                data-icon="inline-start"
              />
              Delete
            </Button>
          ) : null}
          <Button
            type="button"
            variant="secondary"
            disabled={!isDirty || busy}
            onClick={() => {
              reset(toFormValues(role));
              setFormError(null);
              setMatrixErrors([]);
            }}
          >
            Discard
          </Button>
          <Button type="submit" disabled={!isDirty || busy}>
            <HugeiconsIcon
              icon={FloppyDiskIcon}
              strokeWidth={2}
              data-icon="inline-start"
            />
            {isSaving ? "Saving…" : "Save changes"}
          </Button>
        </div>
      </div>

      <div aria-live="polite">
        {formError ? (
          <Alert variant="destructive">
            <AlertDescription>{formError}</AlertDescription>
          </Alert>
        ) : null}
      </div>

      <div className="max-w-xl">
        <FieldGroup>
          <Field data-invalid={errors.name ? true : undefined}>
            <FieldLabel htmlFor="role-name">Name</FieldLabel>
            <Input
              id="role-name"
              aria-invalid={errors.name ? true : undefined}
              {...register("name")}
            />
            {errors.name ? (
              <FieldError role="alert">{errors.name.message}</FieldError>
            ) : null}
          </Field>
          <Field data-invalid={errors.description ? true : undefined}>
            <FieldLabel htmlFor="role-description">Description</FieldLabel>
            <Textarea
              id="role-description"
              rows={2}
              aria-invalid={errors.description ? true : undefined}
              {...register("description")}
            />
            {errors.description ? (
              <FieldError role="alert">{errors.description.message}</FieldError>
            ) : null}
          </Field>
        </FieldGroup>
      </div>

      <section className="flex flex-col gap-3">
        <div>
          <h3 className="text-sm font-semibold">Permissions</h3>
          <p className="text-sm text-muted-foreground">
            Turning on any action also turns on View. Scope sets whose records
            the role can reach.
          </p>
        </div>
        <div className="flex flex-col gap-3">
          {matrixErrors.length > 0 ? (
            <div role="alert" className="text-sm text-destructive">
              {matrixErrors.map((message) => (
                <p key={message}>{message}</p>
              ))}
            </div>
          ) : null}
          <PermissionMatrixTable
            value={permissions}
            disabled={busy}
            onChange={(next) =>
              setValue("permissions", next, { shouldDirty: true })
            }
          />
        </div>
      </section>

      <DeleteRoleDialog
        roleId={role.id}
        roleName={role.name}
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        onDeleted={onDeleted}
      />
    </form>
  );
}
