import type { Metadata } from "next";
import { LegalNavLinks } from "@/components/legal/LegalNavLinks";

// Each page sets its own title (`/q`, `/p`): none names a number, client or company.
export const metadata: Metadata = {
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
      <LegalNavLinks
        only={["/privacy-policy", "/terms-of-service"]}
        className="mx-auto flex w-full max-w-4xl justify-center px-4 pb-8 sm:px-6"
      />
    </div>
  );
}
