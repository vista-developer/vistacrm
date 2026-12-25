"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { ScrollDialogContent } from "@/components/common/ScrollDialogContent";
import { AvatarField } from "@/components/profile/AvatarField";
import { EmailSignatureField } from "@/components/profile/EmailSignatureField";
import { Skeleton } from "@/components/ui/skeleton";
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
import { Input } from "@/components/ui/input";
import { normalizeSignature, signatureStats } from "@/lib/email-signature";
import { useAppDispatch } from "@/store";
import {
  usersApi,
  useGetUserQuery,
  useRemoveUserAvatarMutation,
  useUpdateUserMutation,
} from "@/store/api/usersApi";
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
  const dispatch = useAppDispatch();
  const [updateUser, { isLoading }] = useUpdateUserMutation();
  const [removeAvatar] = useRemoveUserAvatarMutation();
  // The list row is a snapshot; the detail also has the signature and follows picture changes.
  const { data: detail, isError: detailFailed } = useGetUserQuery(user.id);
  const [signatureDraft, setSignatureDraft] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [signatureError, setSignatureError] = useState<string | undefined>();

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
    setSignatureError(undefined);
    const body: {
      name?: string;
      email?: string;
      emailSignature?: string | null;
    } = {};
    if (values.name !== user.name) body.name = values.name;
    if (values.email.toLowerCase() !== user.email) body.email = values.email;
    if (detail && signatureDraft !== null) {
      const next = normalizeSignature(signatureDraft);
      if (next !== detail.emailSignature) body.emailSignature = next;
    }
    if (!body.name && !body.email && body.emailSignature === undefined) {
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
      const signatureMessage = isApiError(err)
        ? err.fieldErrors?.emailSignature?.[0]
        : undefined;
      if (signatureMessage) {
        setSignatureError(signatureMessage);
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

  const person = detail ?? user;
  const signatureChanged =
    detail !== undefined &&
    signatureDraft !== null &&
    normalizeSignature(signatureDraft) !== detail.emailSignature;
  const signatureStat = signatureStats(signatureDraft ?? "");
  const signatureInvalid = signatureStat.tooLong || signatureStat.tooManyLines;

  return (
    <Dialog open onOpenChange={close}>
      <ScrollDialogContent
        className="sm:max-w-4xl"
        showCloseButton={!isLoading}
      >
        <DialogHeader>
          <DialogTitle>Edit {user.name}</DialogTitle>
          <DialogDescription>
            Changing the email revokes any invite link that has not been used.
            The picture is saved as soon as you choose it.
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={handleSubmit(onSubmit)}
          noValidate
          aria-busy={isLoading}
          className="grid gap-6"
        >
          <div className="grid gap-6 md:grid-cols-[18rem_minmax(0,1fr)]">
            <div className="flex flex-col gap-2">
              <p className="text-sm font-medium">Profile picture</p>
              <AvatarField
                person={person}
                idPrefix="edit-user-avatar"
                stacked
                disabled={isLoading}
                onUpload={async (file, progressKey) => {
                  await dispatch(
                    usersApi.endpoints.uploadUserAvatar.initiate(
                      { id: user.id, file, progressKey },
                      { track: false },
                    ),
                  ).unwrap();
                }}
                onRemove={async () => {
                  await removeAvatar(user.id).unwrap();
                }}
              />
            </div>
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
              {detail ? (
                <EmailSignatureField
                  layout="stacked"
                  showSave={false}
                  value={detail.emailSignature}
                  senderName={user.name}
                  saving={isLoading}
                  error={signatureError}
                  onDraftChange={setSignatureDraft}
                />
              ) : detailFailed ? (
                <p role="alert" className="text-sm text-destructive">
                  The email signature could not be loaded.
                </p>
              ) : (
                <Skeleton
                  className="h-40 w-full"
                  aria-label="Loading signature"
                />
              )}
            </FieldGroup>
          </div>
          <DialogFooter className="sticky bottom-0 -mx-6 -mb-6 rounded-b-4xl border-t border-border/60 bg-popover px-6 py-4">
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
              disabled={
                isLoading || signatureInvalid || (!isDirty && !signatureChanged)
              }
            >
              {isLoading ? "Saving…" : "Save changes"}
            </Button>
          </DialogFooter>
        </form>
      </ScrollDialogContent>
    </Dialog>
  );
}
