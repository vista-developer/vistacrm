import type { Metadata } from "next";
import { LegalDocument } from "@/components/legal/LegalDocument";
import { PRIVACY_POLICY } from "@/lib/legal/privacy-policy";

export const metadata: Metadata = {
  title: "Privacy policy",
  description: "How we collect, use and protect personal data.",
};

export default function PrivacyPolicyPage() {
  return <LegalDocument text={PRIVACY_POLICY} />;
}
