import { Suspense } from "react";
import { cookies } from "next/headers";
import { AuthGate } from "@/components/auth/AuthGate";
import { AppShell } from "@/components/layout/AppShell";

// Cookie name written by the shadcn sidebar primitive (ui/sidebar.tsx).
const SIDEBAR_COOKIE_NAME = "sidebar_state";

async function Shell({ children }: { children: React.ReactNode }) {
  const cookieStore = await cookies();
  const defaultOpen = cookieStore.get(SIDEBAR_COOKIE_NAME)?.value !== "false";
  return <AppShell defaultOpen={defaultOpen}>{children}</AppShell>;
}

export default function ProtectedLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <Suspense fallback={null}>
      <AuthGate>
        <Shell>{children}</Shell>
      </AuthGate>
    </Suspense>
  );
}
