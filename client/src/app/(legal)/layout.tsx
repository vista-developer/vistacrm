import type { Metadata } from "next";
import Link from "next/link";
import { LegalFooterName } from "@/components/legal/LegalFooterName";
import { LegalNavLinks } from "@/components/legal/LegalNavLinks";
import { BrandMark } from "@/components/layout/BrandMark";

// Unlike the quotation pages, these are meant to be found: Meta asks for the privacy policy link.
export const metadata: Metadata = {
  robots: { index: true, follow: true },
  referrer: "no-referrer",
};

/**
 * The public legal pages: privacy policy, terms of service and Delete my data. No sign-in, no
 * app navigation, no staff data. Keep this layout free of anything from `(protected)`.
 */
export default function LegalLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-background text-foreground">
      <header className="border-b border-border/60 print:hidden">
        <div className="mx-auto flex w-full max-w-3xl flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-3 sm:px-6">
          <Link
            href="/login"
            aria-label="Vista CRM sign-in"
            className="rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <BrandMark />
          </Link>
          <LegalNavLinks label="Legal pages" />
        </div>
      </header>
      <main
        id="main"
        className="mx-auto w-full max-w-3xl flex-1 px-4 py-10 sm:px-6"
      >
        {children}
      </main>
      <footer className="border-t border-border/60 print:hidden">
        <div className="mx-auto flex w-full max-w-3xl flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-6 text-xs text-muted-foreground sm:px-6">
          <LegalFooterName />
          <LegalNavLinks label="Legal pages (footer)" />
        </div>
      </footer>
    </div>
  );
}
