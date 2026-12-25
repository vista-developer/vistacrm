import type { ReactNode } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { ShieldCheckIcon } from "@hugeicons/core-free-icons";
import { LoginBrandPanel } from "@/components/auth/LoginBrandPanel";
import { LegalNavLinks } from "@/components/legal/LegalNavLinks";

type AuthPageShellProps = {
  ariaLabel: string;
  children: ReactNode;
};

export function AuthPageShell({ ariaLabel, children }: AuthPageShellProps) {
  return (
    <main id="main" className="grid min-h-dvh bg-background lg:grid-cols-2">
      <LoginBrandPanel />
      <section
        aria-label={ariaLabel}
        className="flex min-h-dvh flex-col px-6 py-8 sm:px-12 lg:px-10 lg:py-10 xl:px-20"
      >
        <div className="flex items-center justify-between gap-4">
          <div className="inline-flex items-center gap-2.5 text-lg font-semibold lg:hidden">
            <span className="flex size-9 items-center justify-center bg-primary text-primary-foreground">
              <HugeiconsIcon
                icon={ShieldCheckIcon}
                className="size-5"
                aria-hidden="true"
              />
            </span>
            Vista CRM
          </div>
          <span className="hidden text-xs text-muted-foreground lg:inline">
            Staff sign-in
          </span>
        </div>
        <div className="flex flex-1 items-center justify-center py-16 sm:py-20">
          {children}
        </div>
        <div className="flex items-center justify-center gap-2 border-t border-border pt-6 text-xs text-muted-foreground">
          <HugeiconsIcon
            icon={ShieldCheckIcon}
            className="size-4 shrink-0"
            aria-hidden="true"
          />
          <p>Authorised users only.</p>
        </div>
        <LegalNavLinks
          only={["/privacy-policy", "/terms-of-service"]}
          className="flex justify-center pt-3"
        />
      </section>
    </main>
  );
}
