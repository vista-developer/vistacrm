import type { Metadata } from "next";
import { AuthPageShell } from "@/components/auth/AuthPageShell";
import { ForgotPasswordForm } from "@/components/auth/ForgotPasswordForm";

export const metadata: Metadata = {
  title: "Forgot password | Vista CRM",
  description: "Request a link to reset your Vista CRM password.",
};

export default function ForgotPasswordPage() {
  return (
    <AuthPageShell ariaLabel="Forgot your Vista CRM password">
      <ForgotPasswordForm />
    </AuthPageShell>
  );
}
