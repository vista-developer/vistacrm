import type { Metadata } from "next";
import { Suspense } from "react";
import { DataDeletionRequest } from "@/components/legal/DataDeletionRequest";
import { LegalDocument } from "@/components/legal/LegalDocument";
import { MetaDeletionStatus } from "@/components/legal/MetaDeletionStatus";
import { DATA_DELETION } from "@/lib/legal/data-deletion";

export const metadata: Metadata = {
  title: "Delete my data",
  description: "How to ask us to delete your personal data.",
};

export default function DataDeletionPage() {
  return (
    <LegalDocument text={DATA_DELETION}>
      {/* Reads `?code=`, which Meta's deletion link adds. */}
      <Suspense fallback={null}>
        <MetaDeletionStatus />
      </Suspense>
      <DataDeletionRequest />
    </LegalDocument>
  );
}
