"use client";

import { useCallback, useRef, useState } from "react";
import { toast } from "sonner";
import { isApiError } from "@/lib/api-error";
import { downloadObjectUrl } from "@/lib/download";
import { useAppDispatch } from "@/store";
import { billingApi } from "@/store/api/billingApi";

/**
 * Downloads a tax invoice PDF or a payment's proof file. One download at a time; a failure shows a
 * toast. `busyId` is the id being fetched, for disabling its button.
 */
export function useBillingDownload() {
  const dispatch = useAppDispatch();
  const running = useRef(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const run = useCallback(
    async (
      id: string,
      fileName: string,
      endpoint: "openTaxInvoiceFile" | "openPaymentProof",
    ) => {
      if (running.current) return;
      running.current = true;
      setBusyId(id);
      try {
        const url = await dispatch(
          billingApi.endpoints[endpoint].initiate(id, { track: false }),
        ).unwrap();
        downloadObjectUrl(url, fileName);
      } catch (failure) {
        toast.error(
          isApiError(failure)
            ? failure.message
            : "The file could not be downloaded. Try again.",
        );
      } finally {
        running.current = false;
        setBusyId(null);
      }
    },
    [dispatch],
  );

  return {
    busyId,
    downloadTaxInvoice: (id: string, fileName: string) =>
      run(id, fileName, "openTaxInvoiceFile"),
    downloadProof: (id: string, fileName: string) =>
      run(id, fileName, "openPaymentProof"),
  };
}
