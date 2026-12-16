import { HugeiconsIcon } from "@hugeicons/react";
import { ShieldCheckIcon } from "@hugeicons/core-free-icons";

const FEATURES = ["Leads & deals", "Billing reminders", "Client services"];

export function LoginBrandPanel() {
  return (
    <aside className="relative hidden min-h-dvh flex-col overflow-hidden bg-primary text-primary-foreground lg:flex">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-10"
      >
        <svg width="100%" height="100%">
          <defs>
            <pattern
              id="login-grid"
              width="64"
              height="64"
              patternUnits="userSpaceOnUse"
            >
              <path
                d="M64 0H0V64"
                fill="none"
                stroke="currentColor"
                strokeWidth="0.5"
              />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#login-grid)" />
        </svg>
      </div>
      <div className="relative flex flex-1 flex-col px-10 py-10 xl:px-16">
        <div className="inline-flex w-fit items-center gap-3 text-2xl font-semibold">
          <span className="flex size-10 items-center justify-center border border-primary-foreground/40">
            <HugeiconsIcon
              icon={ShieldCheckIcon}
              className="size-6"
              aria-hidden="true"
            />
          </span>
          Vista CRM
        </div>
        <div className="my-auto pt-16 pb-10">
          <p className="mb-6 flex items-center gap-3 text-xs font-medium uppercase tracking-widest">
            <span className="h-px w-8 bg-primary-foreground/60" />
            Client workspace
          </p>
          <p className="max-w-xl text-5xl leading-tight font-medium tracking-tight xl:text-6xl">
            Every client,
            <br />
            every deadline,
            <br />
            <span className="text-primary-foreground/65">one place.</span>
          </p>
          <p className="mt-6 max-w-md text-base leading-relaxed text-primary-foreground/80">
            Track leads, quotations, billing cycles and reminders for every
            client your firm looks after.
          </p>
          <ul className="mt-10 flex flex-wrap gap-x-6 gap-y-3 border-t border-primary-foreground/20 pt-5 text-xs text-primary-foreground/80">
            {FEATURES.map((feature) => (
              <li key={feature}>{feature}</li>
            ))}
          </ul>
        </div>
        <p className="text-xs text-primary-foreground/70">
          Finance, tax and accounting, organised.
        </p>
      </div>
    </aside>
  );
}
