import type { Metadata } from "next";
import { LegalDocument } from "@/components/legal/LegalDocument";
import { TERMS_OF_SERVICE } from "@/lib/legal/terms-of-service";

export const metadata: Metadata = {
  title: "Terms of service",
  description: "The terms for using the links and documents we send you.",
};

export default function TermsOfServicePage() {
  return <LegalDocument text={TERMS_OF_SERVICE} />;
}
