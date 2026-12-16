"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { useForgotPasswordMutation } from "@/store/api/authApi";
import { isApiError } from "@/lib/api-error";
import { cn } from "@/lib/utils";

const forgotSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, "Email is required")
    .email("Enter a valid email address"),
});

type ForgotValues = z.infer<typeof forgotSchema>;

export function ForgotPasswordForm() {
  const [forgotPassword, { isLoading }] = useForgotPasswordMutation();
  const [formError, setFormError] = useState<string | null>(null);
  const [retrySeconds, setRetrySeconds] = useState(0);
  const [sentTo, setSentTo] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<ForgotValues>({ resolver: zodResolver(forgotSchema) });

  // Count down while a 429 block is active.
  useEffect(() => {
    if (retrySeconds <= 0) return;
    const id = window.setTimeout(() => setRetrySeconds((s) => s - 1), 1000);
    return () => window.clearTimeout(id);
  }, [retrySeconds]);

  const blocked = retrySeconds > 0;

  async function send(email: string) {
    setFormError(null);
    try {
      await forgotPassword({ email }).unwrap();
      setSentTo(email);
    } catch (err) {
      if (!isApiError(err)) {
        setFormError("Something went wrong. Try again.");
        return;
      }
      const emailMessages = err.fieldErrors?.email;
      if (emailMessages?.length && sentTo === null) {
        setError("email", { message: emailMessages[0] });
        return;
      }
      if (err.status === 429) {
        setFormError(err.message);
        if (err.retryAfterSeconds) setRetrySeconds(err.retryAfterSeconds);
        return;
      }
      setFormError("Something went wrong. Try again.");
    }
  }

  const sent = sentTo !== null;

  // One persistent live region, mounted in both states, so the swap to the
  // confirmation is announced.
  const header = (
    <div role="status" aria-live="polite" className={sent ? "mb-6" : "mb-10"}>
      <p className="mb-3 text-xs font-semibold uppercase tracking-widest text-primary">
        Account recovery
      </p>
      <h1 className="text-4xl font-semibold tracking-tight">
        {sent ? "Check your email" : "Forgot your password?"}
      </h1>
      <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
        {sent
          ? `If an account exists for ${sentTo}, we've sent a link to reset your password. The link expires in 30 minutes.`
          : "Enter your work email and we'll send you a link to reset it."}
      </p>
    </div>
  );

  if (sentTo !== null) {
    return (
      <div className="w-full max-w-md">
        {header}
        <div aria-live="polite" className="mb-4">
          {formError ? (
            <Alert variant="destructive">
              <AlertDescription>{formError}</AlertDescription>
            </Alert>
          ) : null}
        </div>
        <div className="flex flex-col gap-3 sm:flex-row">
          <Button
            type="button"
            variant="secondary"
            size="lg"
            disabled={isLoading || blocked}
            onClick={() => void send(sentTo)}
          >
            {isLoading ? "Sending link..." : "Send another link"}
          </Button>
          <Link
            href="/login"
            className={cn(buttonVariants({ variant: "link", size: "lg" }))}
          >
            Back to sign in
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full max-w-md">
      {header}
      <form
        onSubmit={handleSubmit((values) => send(values.email))}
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
          <Field data-invalid={errors.email ? true : undefined}>
            <FieldLabel htmlFor="email">Email</FieldLabel>
            <Input
              id="email"
              type="email"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="you@company.com"
              aria-invalid={errors.email ? true : undefined}
              {...register("email")}
            />
            {errors.email ? (
              <FieldError role="alert">{errors.email.message}</FieldError>
            ) : null}
          </Field>
          <Button
            type="submit"
            size="lg"
            className="w-full"
            disabled={isLoading || blocked}
          >
            {isLoading ? "Sending link..." : "Send reset link"}
          </Button>
          <div className="flex justify-center">
            <Link
              href="/login"
              className={cn(buttonVariants({ variant: "link", size: "sm" }))}
            >
              Back to sign in
            </Link>
          </div>
        </FieldGroup>
      </form>
    </div>
  );
}
