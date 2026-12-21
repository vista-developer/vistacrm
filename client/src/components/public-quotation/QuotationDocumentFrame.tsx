"use client";

import { useState } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowDown01Icon, ArrowUp01Icon } from "@hugeicons/core-free-icons";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useMinWidth } from "@/hooks/useMinWidth";
import { isApiError } from "@/lib/api-error";
import { publicErrorMessage } from "@/lib/public-quotation";
import { useGetPublicQuotationDocumentQuery } from "@/store/api/publicQuotationApi";

const FRAME_HEIGHT = "h-[75vh]";

/**
 * The quotation exactly as it was sent, in a frame that cannot run scripts, submit forms or reach
 * this page (`sandbox=""` with `srcDoc`; the HTML is never put into this page). On a phone it
 * starts closed behind a button and is downloaded only when opened; from `md` up it shows at once.
 */
export function QuotationDocumentFrame({ linkVersion }: { linkVersion: number }) {
  const wide = useMinWidth(768);
  const [open, setOpen] = useState(false);
  const wanted = wide || open;
  const { data, error, isFetching, refetch } = useGetPublicQuotationDocumentQuery(
    linkVersion,
    { skip: !wanted },
  );

  return (
    <section aria-labelledby="document-heading" className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="document-heading" className="text-lg font-semibold">
          Full quotation
        </h2>
        {wide ? null : (
          <Button
            type="button"
            variant="outline"
            aria-expanded={open}
            onClick={() => setOpen((value) => !value)}
          >
            <HugeiconsIcon
              icon={open ? ArrowUp01Icon : ArrowDown01Icon}
              strokeWidth={2}
              data-icon="inline-start"
            />
            {open ? "Hide full quotation" : "View full quotation"}
          </Button>
        )}
      </div>
      {!wanted ? null : data ? (
        <iframe
          title="Quotation document"
          sandbox=""
          srcDoc={data.html}
          referrerPolicy="no-referrer"
          className={`${FRAME_HEIGHT} w-full rounded-2xl bg-card ring-1 ring-border`}
        />
      ) : error ? (
        <Alert variant="destructive">
          <AlertDescription className="flex flex-wrap items-center gap-3">
            {isApiError(error)
              ? publicErrorMessage(error)
              : "The quotation could not be loaded."}
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={isFetching}
              onClick={() => void refetch()}
            >
              Try again
            </Button>
          </AlertDescription>
        </Alert>
      ) : (
        <Skeleton
          aria-busy="true"
          aria-label="Loading the quotation"
          className={`${FRAME_HEIGHT} w-full rounded-2xl`}
        />
      )}
    </section>
  );
}
