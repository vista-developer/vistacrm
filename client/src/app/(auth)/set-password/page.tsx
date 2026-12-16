import type { Metadata } from "next";
import { AuthPageShell } from "@/components/auth/AuthPageShell";
import { ResetPasswordForm } from "@/components/auth/ResetPasswordForm";

export const metadata: Metadata = {
  title: "Set your password | Vista CRM",
  description: "Choose a password to activate your Vista CRM account.",
  referrer: "no-referrer",
};

export default function SetPasswordPage() {
  return (
    <AuthPageShell ariaLabel="Set your Vista CRM password">
      <ResetPasswordForm variant="invite" />
    </AuthPageShell>
  );
}
