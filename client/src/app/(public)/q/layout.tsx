import type { Metadata } from "next";

// No number, client name or company in the title: it shows in browser history and link previews.
export const metadata: Metadata = {
  title: "Quotation",
  description: "View and accept your quotation.",
};

export default function QuotationLayout({ children }: { children: React.ReactNode }) {
  return children;
}
