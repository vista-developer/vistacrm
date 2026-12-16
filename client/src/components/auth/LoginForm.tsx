"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Alert, AlertDescription } from "@/components/ui/alert";
import Link from "next/link";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/auth/PasswordInput";
import { useLazyGetMeQuery, useLoginMutation } from "@/store/api/authApi";
import { isApiError } from "@/lib/api-error";
import { safeNextPath } from "@/lib/safe-next-path";

const loginSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, "Email is required")
    .email("Enter a valid email address"),
  password: z.string().min(1, "Password is required"),
});

type LoginValues = z.infer<typeof loginSchema>;

export function LoginForm() {
  const router = useRouter();
  const next = safeNextPath(useSearchParams().get("next"));
  const [login, { isLoading }] = useLoginMutation();
  const [fetchMe] = useLazyGetMeQuery();
  const [formError, setFormError] = useState<string | null>(null);
  const [retrySeconds, setRetrySeconds] = useState(0);

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<LoginValues>({ resolver: zodResolver(loginSchema) });

  // Already signed in: skip the form.
  useEffect(() => {
    let active = true;
    fetchMe()
      .unwrap()
      .then(() => {
        if (active) router.replace(next);
      })
      .catch((error: unknown) => {
        // Not signed in (or offline): stay on the form.
        void error;
      });
    return () => {
      active = false;
    };
  }, [fetchMe, next, router]);

  // Count down while a 429 block is active.
  useEffect(() => {
    if (retrySeconds <= 0) return;
    const id = window.setTimeout(() => setRetrySeconds((s) => s - 1), 1000);
    return () => window.clearTimeout(id);
  }, [retrySeconds]);

  const blocked = retrySeconds > 0;

  async function onSubmit(values: LoginValues) {
    setFormError(null);
    try {
      await login(values).unwrap();
      router.replace(next);
    } catch (err) {
      if (!isApiError(err)) {
        setFormError("Something went wrong. Try again.");
        return;
      }
      if (err.fieldErrors) {
        for (const [field, messages] of Object.entries(err.fieldErrors)) {
          if (field === "email" || field === "password") {
            setError(field, { message: messages[0] });
          }
        }
      }
      setFormError(err.message);
      if (err.status === 429 && err.retryAfterSeconds) {
        setRetrySeconds(err.retryAfterSeconds);
      }
    }
  }

  return (
    <div className="w-full max-w-md">
      <div className="mb-10">
        <p className="mb-3 text-xs font-semibold uppercase tracking-widest text-primary">
          Client workspace
        </p>
        <h1 className="text-4xl font-semibold tracking-tight">Welcome back.</h1>
        <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
          Sign in to manage leads, clients and billing reminders.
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
          <Field data-invalid={errors.password ? true : undefined}>
            <FieldLabel htmlFor="password">Password</FieldLabel>
            <PasswordInput
              id="password"
              autoComplete="current-password"
              disabled={isLoading}
              aria-invalid={errors.password ? true : undefined}
              {...register("password")}
            />
            {errors.password ? (
              <FieldError role="alert">{errors.password.message}</FieldError>
            ) : null}
          </Field>
          <div className="flex justify-end" data-slot="login-forgot-password">
            <Link
              href="/forgot-password"
              className={cn(buttonVariants({ variant: "link", size: "sm" }))}
            >
              Forgot password?
            </Link>
          </div>
          <Button
            type="submit"
            size="lg"
            className="w-full"
            disabled={isLoading || blocked}
          >
            {isLoading ? "Signing in..." : "Sign in"}
          </Button>
        </FieldGroup>
      </form>
    </div>
  );
}
