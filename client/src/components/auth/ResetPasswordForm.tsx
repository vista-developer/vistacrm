"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Skeleton } from "@/components/ui/skeleton";
import { PasswordInput } from "@/components/auth/PasswordInput";
import { PasswordRequirementList } from "@/components/auth/PasswordRequirementList";
import { useResetPasswordMutation } from "@/store/api/authApi";
import { isApiError } from "@/lib/api-error";
import { INVALID_INVITE_LINK, INVALID_RESET_LINK } from "@/lib/constants";
import { newPasswordSchema } from "@/lib/password-policy";
import { cn } from "@/lib/utils";

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

const resetSchema = z
  .object({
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
  });

type ResetValues = z.infer<typeof resetSchema>;

type TokenState =
  { status: "reading" } | { status: "ready"; token: string | null };

export function ResetPasswordForm({
  variant = "reset",
}: {
  variant?: "reset" | "invite";
}) {
  const isInvite = variant === "invite";
  const router = useRouter();
  const [resetPassword, { isLoading }] = useResetPasswordMutation();
  const [tokenState, setTokenState] = useState<TokenState>({
    status: "reading",
  });
  const [invalid, setInvalid] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [retrySeconds, setRetrySeconds] = useState(0);
  const hashRead = useRef(false);

  const {
    register,
    handleSubmit,
    setError,
    control,
    formState: { errors },
  } = useForm<ResetValues>({
    resolver: zodResolver(resetSchema),
    defaultValues: { newPassword: "", confirmPassword: "" },
  });
  const newPassword = useWatch({ control, name: "newPassword" }) ?? "";

  // Read the token from the fragment once, then strip it from the address bar.
  useEffect(() => {
    if (hashRead.current) return;
    hashRead.current = true;
    const raw = new URLSearchParams(window.location.hash.slice(1)).get("token");
    window.history.replaceState(null, "", window.location.pathname);
    // Reading browser-only state after hydration avoids a server/client mismatch.
    setTokenState({
      status: "ready",
      token: raw && TOKEN_PATTERN.test(raw) ? raw : null,
    });
  }, []);

  // Count down while a 429 block is active.
  useEffect(() => {
    if (retrySeconds <= 0) return;
    const id = window.setTimeout(() => setRetrySeconds((s) => s - 1), 1000);
    return () => window.clearTimeout(id);
  }, [retrySeconds]);

  const blocked = retrySeconds > 0;

  if (tokenState.status === "reading") {
    return (
      <div className="w-full max-w-md" aria-busy="true">
        <Skeleton className="mb-3 h-4 w-32" />
        <Skeleton className="mb-3 h-10 w-full" />
        <Skeleton className="mb-10 h-10 w-full" />
        <Skeleton className="h-10 w-full" />
      </div>
    );
  }

  const token = tokenState.token;

  if (token === null || invalid) {
    return (
      <div className="w-full max-w-md">
        <div className="mb-6">
          <p className="mb-3 text-xs font-semibold uppercase tracking-widest text-primary">
            {isInvite ? "Welcome" : "Account recovery"}
          </p>
          <h1 className="text-4xl font-semibold tracking-tight">
            Link not valid
          </h1>
        </div>
        <Alert variant="destructive" role="alert">
          <AlertDescription>
            {isInvite ? INVALID_INVITE_LINK : INVALID_RESET_LINK}
          </AlertDescription>
        </Alert>
        <div className="mt-6 flex flex-col gap-3 sm:flex-row">
          {isInvite ? null : (
            <Link
              href="/forgot-password"
              className={cn(buttonVariants({ size: "lg" }))}
            >
              Request a new link
            </Link>
          )}
          <Link
            href="/login"
            className={cn(
              buttonVariants({
                variant: isInvite ? "default" : "link",
                size: "lg",
              }),
            )}
          >
            Back to sign in
          </Link>
        </div>
      </div>
    );
  }

  async function onSubmit(values: ResetValues) {
    setFormError(null);
    try {
      await resetPassword({
        token: token as string,
        newPassword: values.newPassword,
      }).unwrap();
      toast.success(
        isInvite
          ? "Password set. Sign in to continue."
          : "Password reset. Sign in with your new password.",
      );
      router.replace("/login");
    } catch (err) {
      if (!isApiError(err)) {
        setFormError("Something went wrong. Try again.");
        return;
      }
      if (err.status === 429) {
        setFormError(err.message);
        if (err.retryAfterSeconds) setRetrySeconds(err.retryAfterSeconds);
        return;
      }
      if (err.status === 400) {
        if (err.fieldErrors?.token || err.message === INVALID_RESET_LINK) {
          setInvalid(true);
          return;
        }
        const passwordMessages = err.fieldErrors?.newPassword;
        if (passwordMessages?.length) {
          setError("newPassword", { message: passwordMessages.join(". ") });
          return;
        }
        if (!err.fieldErrors) {
          setInvalid(true);
          return;
        }
      }
      setFormError("Something went wrong. Try again.");
    }
  }

  return (
    <div className="w-full max-w-md">
      <div className="mb-10">
        <p className="mb-3 text-xs font-semibold uppercase tracking-widest text-primary">
          {isInvite ? "Welcome" : "Account recovery"}
        </p>
        <h1 className="text-4xl font-semibold tracking-tight">
          {isInvite ? "Set your password" : "Set a new password"}
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
          {isInvite
            ? "Choose a password to activate your Vista CRM account."
            : "Choose a new password for your Vista CRM account. You'll be signed out everywhere else."}
        </p>
      </div>
      <form onSubmit={handleSubmit(onSubmit)} noValidate aria-busy={isLoading}>
        <FieldGroup>
          <div aria-live="polite">
            {formError ? (
              <Alert variant="destructive">
                <AlertDescription>{formError}</AlertDescription>
              </Alert>
            ) : null}
          </div>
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
              <FieldError role="alert">{errors.newPassword.message}</FieldError>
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
          <Button
            type="submit"
            size="lg"
            className="w-full"
            disabled={isLoading || blocked}
          >
            {isLoading
              ? isInvite
                ? "Saving..."
                : "Resetting..."
              : isInvite
                ? "Set password"
                : "Reset password"}
          </Button>
        </FieldGroup>
      </form>
    </div>
  );
}
