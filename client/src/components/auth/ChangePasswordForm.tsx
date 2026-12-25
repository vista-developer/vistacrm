"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { PasswordInput } from "@/components/auth/PasswordInput";
import { PasswordRequirementList } from "@/components/auth/PasswordRequirementList";
import { useChangePasswordMutation } from "@/store/api/authApi";
import { isApiError } from "@/lib/api-error";
import { newPasswordSchema } from "@/lib/password-policy";

const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "Current password is required"),
    newPassword: newPasswordSchema,
    confirmPassword: z.string().min(1, "Confirm your new password"),
  })
  .superRefine((values, ctx) => {
    if (
      values.confirmPassword &&
      values.newPassword !== values.confirmPassword
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["confirmPassword"],
        message: "Passwords do not match",
      });
    }
    if (values.newPassword && values.newPassword === values.currentPassword) {
      ctx.addIssue({
        code: "custom",
        path: ["newPassword"],
        message: "New password must be different from the current password",
      });
    }
  });

type ChangePasswordValues = z.infer<typeof changePasswordSchema>;

const EMPTY: ChangePasswordValues = {
  currentPassword: "",
  newPassword: "",
  confirmPassword: "",
};

/** `card` is the stand-alone Card; `plain` is the bare form for a page that has its own surface. */
export function ChangePasswordForm({
  variant = "card",
}: {
  variant?: "card" | "plain";
}) {
  const [changePassword, { isLoading }] = useChangePasswordMutation();
  const [formError, setFormError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    setError,
    reset,
    control,
    formState: { errors },
  } = useForm<ChangePasswordValues>({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: EMPTY,
  });

  const newPassword = useWatch({ control, name: "newPassword" }) ?? "";

  async function onSubmit(values: ChangePasswordValues) {
    setFormError(null);
    try {
      await changePassword({
        currentPassword: values.currentPassword,
        newPassword: values.newPassword,
      }).unwrap();
      toast.success("Password changed. Other sessions were signed out.");
      reset(EMPTY);
    } catch (err) {
      if (!isApiError(err)) {
        setFormError("Something went wrong. Try again.");
        return;
      }
      let placed = false;
      for (const [field, messages] of Object.entries(err.fieldErrors ?? {})) {
        if (field === "currentPassword" || field === "newPassword") {
          setError(field, { message: messages.join(". ") });
          placed = true;
        }
      }
      if (!placed) setFormError(err.message);
    }
  }

  const form = (
    <form onSubmit={handleSubmit(onSubmit)} noValidate>
          <FieldGroup>
            <div aria-live="polite">
              {formError ? (
                <Alert variant="destructive">
                  <AlertDescription>{formError}</AlertDescription>
                </Alert>
              ) : null}
            </div>
            <Field data-invalid={errors.currentPassword ? true : undefined}>
              <FieldLabel htmlFor="currentPassword">
                Current password
              </FieldLabel>
              <PasswordInput
                id="currentPassword"
                autoComplete="current-password"
                aria-invalid={errors.currentPassword ? true : undefined}
                {...register("currentPassword")}
              />
              {errors.currentPassword ? (
                <FieldError role="alert">
                  {errors.currentPassword.message}
                </FieldError>
              ) : null}
            </Field>
            <Field data-invalid={errors.newPassword ? true : undefined}>
              <FieldLabel htmlFor="newPassword">New password</FieldLabel>
              <PasswordInput
                id="newPassword"
                autoComplete="new-password"
                aria-invalid={errors.newPassword ? true : undefined}
                aria-describedby="password-requirements"
                {...register("newPassword")}
              />
              <PasswordRequirementList
                id="password-requirements"
                password={newPassword}
                touched={newPassword.length > 0}
              />
              {errors.newPassword ? (
                <FieldError role="alert">
                  {errors.newPassword.message}
                </FieldError>
              ) : null}
            </Field>
            <Field data-invalid={errors.confirmPassword ? true : undefined}>
              <FieldLabel htmlFor="confirmPassword">
                Confirm new password
              </FieldLabel>
              <PasswordInput
                id="confirmPassword"
                autoComplete="new-password"
                aria-invalid={errors.confirmPassword ? true : undefined}
                {...register("confirmPassword")}
              />
              {errors.confirmPassword ? (
                <FieldError role="alert">
                  {errors.confirmPassword.message}
                </FieldError>
              ) : null}
            </Field>
            <Button type="submit" disabled={isLoading}>
              {isLoading ? "Saving..." : "Change password"}
            </Button>
          </FieldGroup>
        </form>
  );

  if (variant === "plain") return form;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Change password</CardTitle>
        <CardDescription>
          Your other sessions will be signed out.
        </CardDescription>
      </CardHeader>
      <CardContent>{form}</CardContent>
    </Card>
  );
}
