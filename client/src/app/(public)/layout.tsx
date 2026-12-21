import type { Metadata } from "next";

// No number, client name or company in the title: it shows in browser history and link previews.
export const metadata: Metadata = {
  title: "Quotation",
  description: "View and accept your quotation.",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

/**
 * The pages a client opens from an email or WhatsApp. They stand alone: no sign-in, no app
 * navigation, no staff data. Keep this layout free of anything from `(protected)`.
 */
export default function PublicLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-dvh bg-muted/40">
      <main className="mx-auto w-full max-w-4xl px-4 py-6 sm:px-6 sm:py-10">
        {children}
      </main>
    </div>
  );
}
