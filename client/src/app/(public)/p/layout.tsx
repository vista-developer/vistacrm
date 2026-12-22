import type { Metadata } from "next";

// No number, client name or company in the title: it shows in browser history and link previews.
export const metadata: Metadata = {
  title: "Proforma invoice",
  description: "View and pay your proforma invoice.",
};

export default function ProformaLayout({ children }: { children: React.ReactNode }) {
  return children;
}
