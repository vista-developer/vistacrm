"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { skipToken } from "@reduxjs/toolkit/query";
import { HugeiconsIcon } from "@hugeicons/react";
import { Clock01Icon, Download04Icon, Link01Icon } from "@hugeicons/core-free-icons";
import { toast } from "sonner";
import { BankDetails } from "@/components/public-proforma/BankDetails";
import { PayPanel } from "@/components/public-proforma/PayPanel";
import { ProformaDocumentFrame } from "@/components/public-proforma/ProformaDocumentFrame";
import { ProformaSummary } from "@/components/public-proforma/ProformaSummary";
import { PublicNotice } from "@/components/public/PublicNotice";
import { SellerContact } from "@/components/public/SellerContact";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { usePollWhileVisible } from "@/hooks/usePollWhileVisible";
import { isApiError } from "@/lib/api-error";
import { downloadObjectUrl } from "@/lib/download";
import { formatMoneyExact } from "@/lib/money";
import { proformaPdfFileName } from "@/lib/proformas";
import { captureProformaToken } from "@/lib/proforma-token";
import {
  formatCalendarDay,
  INVALID_QUOTATION_LINK,
  publicErrorMessage,
} from "@/lib/public-quotation";
import { useAppDispatch } from "@/store";
import {
  publicProformaApi,
  useGetPublicProformaQuery,
} from "@/store/api/publicProformaApi";
import type { PublicProforma, PublicProformaEnded } from "@/types";

const PROCESSING_POLL_MS = 5000;
const PROCESSING_POLL_LIMIT_MS = 120_000;

type Session = {
  token: string | null;
  /** Cache key only (never the token): bumps when another link is opened in this tab. */
  link: number;
  /** From the return page after a Stripe page was left. */
  cancelled: boolean;
};

function readCancelled(): boolean {
  return new URLSearchParams(window.location.search).get("result") === "cancelled";
}

function isEnded(proforma: PublicProforma): proforma is PublicProformaEnded {
  return proforma.state !== "OPEN";
}

function PageSkeleton() {
  return (
    <div className="grid gap-5" aria-busy="true" aria-label="Loading the proforma invoice">
      <Skeleton className="h-4 w-40" />
      <Skeleton className="h-9 w-56" />
      <Skeleton className="h-10 w-48" />
      <Skeleton className="h-28 w-full rounded-2xl" />
      <Skeleton className="h-64 w-full rounded-2xl" />
    </div>
  );
}

function EndedNotice({ proforma }: { proforma: PublicProformaEnded }) {
  const copy =
    proforma.state === "CANCELLED"
      ? {
          title: "This proforma invoice was cancelled",
          text: "Please don't pay it. Contact us if you have questions.",
          icon: Clock01Icon,
        }
      : {
          title: "This proforma invoice is closed",
          text: "It can no longer be paid here. Contact us if you have questions.",
          icon: Link01Icon,
        };
  return (
    <PublicNotice title={copy.title} icon={copy.icon}>
      <p className="text-muted-foreground">
        {proforma.number}. {copy.text}
      </p>
      <SellerContact seller={proforma.seller} />
    </PublicNotice>
  );
}

/**
 * The client's page behind `/p#token=...`. It reads the token once, then shows what is asked, how
 * to pay (card on Stripe, or bank transfer) and the document. It needs no login and uses nothing
 * from the signed-in app. The server decides every state; this page never says "paid" itself.
 */
export function PublicProformaView() {
  const [session, setSession] = useState<Session | null>(null);

  useEffect(() => {
    // Strict mode runs this twice: the first run moves the token from the fragment into memory
    // and strips the address bar, the second finds it in memory.
    const read = () => {
      const { token, fresh } = captureProformaToken();
      const cancelled = readCancelled();
      setSession((previous) => {
        const link = (previous?.link ?? 0) + (fresh && previous ? 1 : 0);
        return previous?.token === token &&
          previous.link === link &&
          previous.cancelled === cancelled
          ? previous
          : { token, link, cancelled };
      });
    };
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);

  if (!session) return <PageSkeleton />;
  // The key starts everything afresh for another link.
  return <OpenedProforma key={session.link} session={session} />;
}

function OpenedProforma({ session }: { session: Session }) {
  const dispatch = useAppDispatch();
  const [downloading, setDownloading] = useState(false);
  const busy = useRef(false);
  const { data, error, isFetching, refetch } = useGetPublicProformaQuery(
    session.token ? session.link : skipToken,
    { refetchOnFocus: true, refetchOnReconnect: true },
  );
  const refresh = useCallback(() => void refetch(), [refetch]);
  // A payment being confirmed is watched for a while; the webhook does the settling.
  const watching =
    data?.state === "OPEN" && data.payment.state === "PROCESSING";
  usePollWhileVisible({
    active: watching,
    intervalMs: PROCESSING_POLL_MS,
    limitMs: PROCESSING_POLL_LIMIT_MS,
    onTick: refresh,
  });

  async function download(number: string) {
    if (busy.current) return;
    busy.current = true;
    setDownloading(true);
    try {
      const url = await dispatch(
        publicProformaApi.endpoints.openPublicProformaPdf.initiate(undefined, {
          track: false,
        }),
      ).unwrap();
      downloadObjectUrl(url, proformaPdfFileName(number));
    } catch (failure) {
      toast.error(
        isApiError(failure)
          ? publicErrorMessage(failure)
          : "The file could not be downloaded. Try again.",
      );
    } finally {
      busy.current = false;
      setDownloading(false);
    }
  }

  if (session.token && !data && !error) return <PageSkeleton />;

  if (!session.token || (isApiError(error) && error.status === 404)) {
    return (
      <PublicNotice title="This link can't be opened">
        <p className="text-muted-foreground">{INVALID_QUOTATION_LINK}</p>
      </PublicNotice>
    );
  }

  if (!data) {
    return (
      <PublicNotice title="The proforma invoice could not be loaded">
        <p className="text-muted-foreground">
          {isApiError(error)
            ? publicErrorMessage(error)
            : "Something went wrong. Try again."}
        </p>
        <Button
          type="button"
          variant="outline"
          disabled={isFetching}
          onClick={() => void refetch()}
        >
          {isFetching ? "Trying…" : "Try again"}
        </Button>
      </PublicNotice>
    );
  }

  if (isEnded(data)) return <EndedNotice proforma={data} />;

  const proforma = data;
  const { payment } = proforma;
  const settled = payment.state === "PAID" || payment.state === "PROCESSING";
  const showBank = proforma.bank !== null && !settled;
  const bank = proforma.bank ? (
    <BankDetails bank={proforma.bank} number={proforma.number} />
  ) : null;

  return (
    <div className="grid gap-5 sm:gap-6">
      <header className="grid gap-3">
        <p className="text-sm text-muted-foreground">
          Proforma invoice from {proforma.seller.name}
        </p>
        <h1 className="text-3xl font-semibold tracking-tight wrap-anywhere tabular-nums">
          {proforma.number}
        </h1>
        <div className="grid gap-0.5 text-sm">
          <p>
            For{" "}
            <span className="font-medium wrap-anywhere">{proforma.clientName}</span>
            {proforma.periodText ? ` · ${proforma.periodText}` : ""}
          </p>
          <p className={proforma.overdue && !settled ? "font-medium text-destructive" : "text-muted-foreground"}>
            Due {formatCalendarDay(proforma.dueOn)}
            {proforma.overdue && !settled ? " · Overdue" : ""}
          </p>
        </div>
        <p className="text-3xl font-semibold tabular-nums">
          {formatMoneyExact(proforma.total, proforma.currency)}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={downloading}
            onClick={() => void download(proforma.number)}
          >
            <HugeiconsIcon icon={Download04Icon} strokeWidth={2} data-icon="inline-start" />
            {downloading ? "Preparing…" : "Download PDF"}
          </Button>
        </div>
      </header>

      {payment.state === "OFF" ? (
        showBank ? (
          bank
        ) : (
          <PublicNotice title="Contact us to pay" icon={Link01Icon}>
            <p className="text-muted-foreground">
              Online payment is not available for this proforma invoice.
            </p>
            <SellerContact seller={proforma.seller} />
          </PublicNotice>
        )
      ) : (
        <>
          <PayPanel
            proforma={proforma}
            cancelled={session.cancelled}
            onRefresh={refresh}
          />
          {showBank ? bank : null}
        </>
      )}

      <ProformaSummary proforma={proforma} />

      {session.token ? <ProformaDocumentFrame linkVersion={session.link} /> : null}

      <footer className="grid gap-2 pt-2">
        <p className="text-sm text-muted-foreground">
          Questions? Contact {proforma.seller.name}.
        </p>
        <SellerContact seller={proforma.seller} />
      </footer>
    </div>
  );
}
