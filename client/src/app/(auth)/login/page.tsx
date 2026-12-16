import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthPageShell } from "@/components/auth/AuthPageShell";
import { LoginForm } from "@/components/auth/LoginForm";

export const metadata: Metadata = {
  title: "Sign in | Vista CRM",
  description: "Sign in to the Vista CRM client workspace.",
};

export default function LoginPage() {
  return (
    <AuthPageShell ariaLabel="Sign in to Vista CRM">
      <Suspense fallback={null}>
        <LoginForm />
      </Suspense>
    </AuthPageShell>
  );
}
