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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  useCreateRoleMutation,
  useLazyGetRoleQuery,
} from "@/store/api/rolesApi";
import { isApiError } from "@/lib/api-error";
import {
  emptyPermissions,
  normalizePermissions,
} from "@/lib/permission-modules";
import type { RoleSummary } from "@/types";

const BLANK = "blank";

const createRoleSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Name must be at least 2 characters")
    .max(80, "Name must be 80 characters or fewer"),
  description: z
    .string()
    .max(300, "Description must be 300 characters or fewer"),
  startFrom: z.string(),
});

type CreateRoleValues = z.infer<typeof createRoleSchema>;

const EMPTY: CreateRoleValues = { name: "", description: "", startFrom: BLANK };

export function RoleCreateDialog({
  open,
  onOpenChange,
  roles,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  roles: RoleSummary[];
  onCreated: (id: string) => void;
}) {
  const [createRole, { isLoading: isCreating }] = useCreateRoleMutation();
  const [loadRole, { isFetching: isCopying }] = useLazyGetRoleQuery();
  const [formError, setFormError] = useState<string | null>(null);
  const pending = isCreating || isCopying;

  const {
    register,
    handleSubmit,
    setError,
    setValue,
    reset,
    control,
    formState: { errors },
  } = useForm<CreateRoleValues>({
    resolver: zodResolver(createRoleSchema),
    defaultValues: EMPTY,
  });

  const startFrom = useWatch({ control, name: "startFrom" });
  const startItems = [
    { value: BLANK, label: "Blank (no access)" },
    ...roles.map((r) => ({ value: r.id, label: r.name })),
  ];

  function close(next: boolean) {
    if (pending) return;
    if (!next) {
      reset(EMPTY);
      setFormError(null);
    }
    onOpenChange(next);
  }

  async function onSubmit(values: CreateRoleValues) {
    setFormError(null);
    try {
      const permissions =
        values.startFrom === BLANK
          ? emptyPermissions()
          : normalizePermissions(
              (await loadRole(values.startFrom).unwrap()).permissions,
            );
      const created = await createRole({
        name: values.name,
        description: values.description.trim() || undefined,
        permissions,
      }).unwrap();
      toast.success("Role created");
      reset(EMPTY);
      onOpenChange(false);
      onCreated(created.id);
    } catch (err) {
      if (!isApiError(err)) {
        setFormError("Something went wrong. Try again.");
        return;
      }
      let placed = false;
      for (const [field, messages] of Object.entries(err.fieldErrors ?? {})) {
        if (field === "name" || field === "description") {
          setError(field, { message: messages.join(". ") });
          placed = true;
        }
      }
      if (err.status === 409) {
        setError("name", { message: err.message });
        placed = true;
      }
      if (!placed) setFormError(err.message);
    }
  }

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add role</DialogTitle>
          <DialogDescription>
            Create a custom role. You can adjust its permissions after it is
            created.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit(onSubmit)} noValidate>
          <FieldGroup>
            <div aria-live="polite">
              {formError ? (
                <Alert variant="destructive">
                  <AlertDescription>{formError}</AlertDescription>
                </Alert>
              ) : null}
            </div>
            <Field data-invalid={errors.name ? true : undefined}>
              <FieldLabel htmlFor="new-role-name">Name</FieldLabel>
              <Input
                id="new-role-name"
                aria-invalid={errors.name ? true : undefined}
                {...register("name")}
              />
              {errors.name ? (
                <FieldError role="alert">{errors.name.message}</FieldError>
              ) : null}
            </Field>
            <Field data-invalid={errors.description ? true : undefined}>
              <FieldLabel htmlFor="new-role-description">
                Description
              </FieldLabel>
              <Textarea
                id="new-role-description"
                rows={2}
                aria-invalid={errors.description ? true : undefined}
                {...register("description")}
              />
              {errors.description ? (
                <FieldError role="alert">
                  {errors.description.message}
                </FieldError>
              ) : null}
            </Field>
            <Field>
              <FieldLabel htmlFor="new-role-start">Start from</FieldLabel>
              <Select
                value={startFrom}
                items={startItems}
                onValueChange={(next) => {
                  if (typeof next === "string") setValue("startFrom", next);
                }}
              >
                <SelectTrigger id="new-role-start" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {startItems.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </FieldGroup>
          <DialogFooter className="mt-6">
            <Button
              type="button"
              variant="secondary"
              onClick={() => close(false)}
              disabled={pending}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? "Creating…" : "Create role"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
