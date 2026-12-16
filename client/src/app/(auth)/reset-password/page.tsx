import type { Metadata } from "next";
import { AuthPageShell } from "@/components/auth/AuthPageShell";
import { ResetPasswordForm } from "@/components/auth/ResetPasswordForm";

export const metadata: Metadata = {
  title: "Reset password | Vista CRM",
  description: "Choose a new password for your Vista CRM account.",
  referrer: "no-referrer",
};

export default function ResetPasswordPage() {
  return (
    <AuthPageShell ariaLabel="Reset your Vista CRM password">
      <ResetPasswordForm />
    </AuthPageShell>
  );
}
