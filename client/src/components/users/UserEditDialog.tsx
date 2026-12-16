"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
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
import { useUpdateUserMutation } from "@/store/api/usersApi";
import { isApiError } from "@/lib/api-error";
import { applyApiError } from "@/lib/form-errors";
import type { UserSummary } from "@/types";

const editUserSchema = z.object({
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
});

type EditUserValues = z.infer<typeof editUserSchema>;

export function UserEditDialog({
  user,
  onClose,
}: {
  user: UserSummary;
  onClose: () => void;
}) {
  const [updateUser, { isLoading }] = useUpdateUserMutation();
  const [formError, setFormError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isDirty },
  } = useForm<EditUserValues>({
    resolver: zodResolver(editUserSchema),
    defaultValues: { name: user.name, email: user.email },
  });

  function close(next: boolean) {
    if (isLoading) return;
    if (!next) onClose();
  }

  async function onSubmit(values: EditUserValues) {
    setFormError(null);
    const body: { name?: string; email?: string } = {};
    if (values.name !== user.name) body.name = values.name;
    if (values.email.toLowerCase() !== user.email) body.email = values.email;
    if (!body.name && !body.email) {
      onClose();
      return;
    }
    try {
      await updateUser({ id: user.id, ...body }).unwrap();
      toast.success("User updated");
      onClose();
    } catch (err) {
      if (isApiError(err) && err.status === 404) {
        toast.error("This user no longer exists.");
        onClose();
        return;
      }
      applyApiError<EditUserValues>(err, {
        setError,
        setFormError,
        fields: ["name", "email"],
        fieldFor: (e) => (e.status === 409 ? "email" : null),
      });
    }
  }

  return (
    <Dialog open onOpenChange={close}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Edit details</DialogTitle>
          <DialogDescription>
            Changing the email revokes any invite link that has not been used.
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
              <FieldLabel htmlFor="edit-user-name">Name</FieldLabel>
              <Input
                id="edit-user-name"
                aria-invalid={errors.name ? true : undefined}
                {...register("name")}
              />
              {errors.name ? (
                <FieldError role="alert">{errors.name.message}</FieldError>
              ) : null}
            </Field>
            <Field data-invalid={errors.email ? true : undefined}>
              <FieldLabel htmlFor="edit-user-email">Email</FieldLabel>
              <Input
                id="edit-user-email"
                type="email"
                aria-invalid={errors.email ? true : undefined}
                {...register("email")}
              />
              {errors.email ? (
                <FieldError role="alert">{errors.email.message}</FieldError>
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
