"use client";

import Link from "next/link";
import { PermissionGate } from "@/components/auth/PermissionGate";
import { ContentSurface } from "@/components/layout/ContentSurface";
import { AutoProformaNotice } from "@/components/proformas/AutoProformaNotice";
import { ProformaStatusBadge } from "@/components/proformas/ProformaStatusBadge";
import type { QuotationDetail } from "@/types";

/**
 * The "Proforma" block of an accepted quotation: the first-payment proforma of the deal with its
 * state, and how the automatic job went. The job's line shows only until the first payment is
 * paid. Nothing is shown when there is neither (the Create proforma button is in the header).
 */
export function QuotationProformaBlock({
  quotation,
}: {
  quotation: QuotationDetail;
}) {
  const first = quotation.firstPayment;
  if (!first) return null;
  const { proforma } = first;
  const automatic = proforma?.state === "PAID" ? null : first.automatic;
  if (!proforma && !automatic) return null;
  return (
    <ContentSurface aria-label="Proforma" className="grid min-w-0 gap-3">
      <h3 className="text-sm font-medium">Proforma</h3>
      {proforma ? (
        <div className="flex flex-wrap items-center gap-3">
          {proforma.id ? (
            <PermissionGate
              module="PROFORMAS"
              action="view"
              fallback={<span className="font-medium tabular-nums">{proforma.number}</span>}
            >
              <Link
                href={`/proformas/${proforma.id}`}
                className="font-medium underline underline-offset-4 tabular-nums"
              >
                {proforma.number}
              </Link>
            </PermissionGate>
          ) : (
            <span className="font-medium tabular-nums">{proforma.number}</span>
          )}
          <ProformaStatusBadge state={proforma.state} testMode={proforma.testMode} />
        </div>
      ) : null}
      {automatic ? (
        <AutoProformaNotice automatic={automatic} pendingText="Being prepared…" />
      ) : null}
    </ContentSurface>
  );
}
