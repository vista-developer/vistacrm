"use client";

import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { HugeiconsIcon } from "@hugeicons/react";
import { Copy01Icon, SparklesIcon } from "@hugeicons/core-free-icons";
import { PasswordInput } from "@/components/auth/PasswordInput";
import { PasswordRequirementList } from "@/components/auth/PasswordRequirementList";
import { ScrollDialogContent } from "@/components/common/ScrollDialogContent";
import { UserAvatar } from "@/components/common/UserAvatar";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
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
import { isApiError } from "@/lib/api-error";
import { applyApiError } from "@/lib/form-errors";
import { generateStrongPassword, newPasswordSchema } from "@/lib/password-policy";
import { useSetUserPasswordMutation } from "@/store/api/usersApi";
import type { UserSummary } from "@/types";

const setPasswordSchema = z
  .object({
    newPassword: newPasswordSchema,
    confirmPassword: z.string().min(1, "Confirm the password"),
  })
  .superRefine((values, ctx) => {
    if (
      values.confirmPassword &&
      values.newPassword !== values.confirmPassword
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["confirmPassword"],
        message: "Passwords don't match",
      });
    }
  });

type SetPasswordValues = z.infer<typeof setPasswordSchema>;

/**
 * Admin sets another person's password. Mounted only while open, so the typed
 * password is dropped from state when the dialog closes.
 */
export function SetPasswordDialog({
  user,
  onClose,
}: {
  user: UserSummary;
  onClose: () => void;
}) {
  const [setUserPassword, { isLoading }] = useSetUserPasswordMutation();
  const [formError, setFormError] = useState<string | null>(null);
  const [visible, setVisible] = useState(false);

  const {
    register,
    handleSubmit,
    setError,
    setValue,
    getValues,
    control,
    formState: { errors },
  } = useForm<SetPasswordValues>({
    resolver: zodResolver(setPasswordSchema),
    defaultValues: { newPassword: "", confirmPassword: "" },
  });

  const newPassword = useWatch({ control, name: "newPassword" }) ?? "";
  const firstName = user.name.split(" ")[0] || user.name;

  function close(next: boolean) {
    if (isLoading) return;
    if (!next) onClose();
  }

  function generate() {
    const password = generateStrongPassword();
    const options = { shouldDirty: true, shouldValidate: true } as const;
    setValue("newPassword", password, options);
    setValue("confirmPassword", password, options);
    setVisible(true);
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(getValues("newPassword"));
      toast.success("Password copied");
    } catch {
      toast.error("Could not copy. Select the password and copy it yourself.");
    }
  }

  async function onSubmit(values: SetPasswordValues) {
    setFormError(null);
    try {
      await setUserPassword({
        id: user.id,
        newPassword: values.newPassword,
      }).unwrap();
      toast.success(
        `Password set for ${user.name}. They were signed out everywhere.`,
      );
      onClose();
    } catch (err) {
      if (isApiError(err) && err.status === 404) {
        toast.error("This user no longer exists.");
        onClose();
        return;
      }
      applyApiError<SetPasswordValues>(err, {
        setError,
        setFormError,
        fields: ["newPassword"],
      });
    }
  }

  return (
    <Dialog open onOpenChange={close}>
      <ScrollDialogContent
        className="md:max-w-3xl"
        showCloseButton={!isLoading}
      >
        <DialogHeader>
          <DialogTitle>Set password</DialogTitle>
          <DialogDescription className="flex items-center gap-2">
            <UserAvatar person={user} size="sm" decorative />
            <span>
              For {user.name} ({user.email})
            </span>
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={handleSubmit(onSubmit)}
          noValidate
          aria-busy={isLoading}
          className="grid gap-6"
        >
          <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_18rem]">
            <FieldGroup>
              <div aria-live="polite">
                {formError ? (
                  <Alert variant="destructive">
                    <AlertDescription>{formError}</AlertDescription>
                  </Alert>
                ) : null}
              </div>
              <Field data-invalid={errors.newPassword ? true : undefined}>
                <FieldLabel htmlFor="set-password-new">New password</FieldLabel>
                <PasswordInput
                  id="set-password-new"
                  autoComplete="new-password"
                  visible={visible}
                  onVisibleChange={setVisible}
                  aria-invalid={errors.newPassword ? true : undefined}
                  aria-describedby="set-password-requirements"
                  {...register("newPassword")}
                />
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="max-md:h-11"
                    disabled={isLoading}
                    onClick={generate}
                  >
                    <HugeiconsIcon
                      icon={SparklesIcon}
                      strokeWidth={2}
                      data-icon="inline-start"
                    />
                    Generate
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="max-md:h-11"
                    disabled={isLoading || newPassword.length === 0}
                    onClick={() => void copy()}
                  >
                    <HugeiconsIcon
                      icon={Copy01Icon}
                      strokeWidth={2}
                      data-icon="inline-start"
                    />
                    Copy
                  </Button>
                </div>
                <PasswordRequirementList
                  id="set-password-requirements"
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
                <FieldLabel htmlFor="set-password-confirm">
                  Confirm password
                </FieldLabel>
                <PasswordInput
                  id="set-password-confirm"
                  autoComplete="new-password"
                  visible={visible}
                  onVisibleChange={setVisible}
                  aria-invalid={errors.confirmPassword ? true : undefined}
                  {...register("confirmPassword")}
                />
                {errors.confirmPassword ? (
                  <FieldError role="alert">
                    {errors.confirmPassword.message}
                  </FieldError>
                ) : null}
              </Field>
            </FieldGroup>
            <div className="flex flex-col gap-3 rounded-xl bg-muted/40 p-4 text-sm">
              <p className="font-medium">What happens next</p>
              <ul className="flex list-disc flex-col gap-2 ps-4 text-muted-foreground">
                <li>{firstName} is signed out on every device.</li>
                <li>
                  Any password reset or invite link they had stops working.
                </li>
                <li>
                  The new password works straight away. They can change it on
                  their Profile page.
                </li>
                <li>Share it with them privately. It is not emailed.</li>
                <li>
                  They get an email saying their password was changed, without
                  the password.
                </li>
              </ul>
            </div>
          </div>
          <DialogFooter className="sticky bottom-0 -mx-6 -mb-6 rounded-b-4xl border-t border-border/60 bg-popover px-6 py-4">
            <Button
              type="button"
              variant="outline"
              onClick={() => close(false)}
              disabled={isLoading}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={isLoading}>
              {isLoading ? "Saving…" : "Set password"}
            </Button>
          </DialogFooter>
        </form>
      </ScrollDialogContent>
    </Dialog>
  );
}
