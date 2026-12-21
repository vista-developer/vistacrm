"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { skipToken } from "@reduxjs/toolkit/query";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  ArrowDown01Icon,
  CheckmarkCircle02Icon,
  Clock01Icon,
  Download04Icon,
  Link01Icon,
} from "@hugeicons/core-free-icons";
import { toast } from "sonner";
import { AcceptQuotationForm } from "@/components/public-quotation/AcceptQuotationForm";
import { PayPanel } from "@/components/public-quotation/PayPanel";
import { usePaymentCheck } from "@/components/public-quotation/usePaymentCheck";
import { PublicNotice } from "@/components/public-quotation/PublicNotice";
import {
  PublicQuotationSummary,
  type ShownQuotation,
} from "@/components/public-quotation/PublicQuotationSummary";
import { QuotationDocumentFrame } from "@/components/public-quotation/QuotationDocumentFrame";
import { SellerContact } from "@/components/public-quotation/SellerContact";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { isApiError } from "@/lib/api-error";
import { downloadObjectUrl } from "@/lib/download";
import {
  formatCalendarDay,
  formatInstantDateTime,
  INVALID_QUOTATION_LINK,
  publicErrorMessage,
} from "@/lib/public-quotation";
import { pdfFileName } from "@/lib/quotations";
import { captureQuotationToken } from "@/lib/quotation-token";
import { useAppDispatch } from "@/store";
import {
  publicQuotationApi,
  useGetPublicQuotationQuery,
} from "@/store/api/publicQuotationApi";
import type { PublicQuotation, PublicQuotationEnded } from "@/types";

/** `state` is a union of literals, which TypeScript does not narrow by comparison alone. */
function isEnded(quotation: PublicQuotation): quotation is PublicQuotationEnded {
  return quotation.state !== "OPEN" && quotation.state !== "ACCEPTED";
}

type Session = {
  token: string | null;
  /** Cache key only (never the token): bumps when another link is opened in this tab. */
  link: number;
  /** From the return page after Stripe: `?result=done` or `?result=cancelled`. */
  result: "done" | "cancelled" | null;
};

function readResult(): Session["result"] {
  const value = new URLSearchParams(window.location.search).get("result");
  return value === "done" || value === "cancelled" ? value : null;
}

function PageSkeleton() {
  return (
    <div
      className="grid gap-5"
      aria-busy="true"
      aria-label="Loading the quotation"
    >
      <Skeleton className="h-4 w-40" />
      <Skeleton className="h-9 w-56" />
      <Skeleton className="h-4 w-48" />
      <Skeleton className="h-64 w-full rounded-2xl" />
      <Skeleton className="h-80 w-full rounded-2xl" />
    </div>
  );
}

function ContactBlock({ quotation }: { quotation: PublicQuotation }) {
  return (
    <footer className="grid gap-2 pt-2">
      <p className="text-sm text-muted-foreground">
        Questions? Contact {quotation.seller.name}.
      </p>
      <SellerContact seller={quotation.seller} />
    </footer>
  );
}

function EndedNotice({
  quotation,
}: {
  quotation: PublicQuotationEnded;
}) {
  const copy = {
    EXPIRED: {
      title: "This quotation has expired",
      text: "It can no longer be accepted. Contact us and we will send a new one.",
      icon: Clock01Icon,
    },
    REPLACED: {
      title: "A newer version was sent",
      text: "Use the link in the latest email.",
      icon: Link01Icon,
    },
    CLOSED: {
      title: "This quotation is closed",
      text: "It can no longer be accepted. Contact us if you have questions.",
      icon: Link01Icon,
    },
  }[quotation.state];
  return (
    <PublicNotice title={copy.title} icon={copy.icon}>
      <p className="text-muted-foreground">
        {quotation.number}. {copy.text}
      </p>
      <SellerContact seller={quotation.seller} />
    </PublicNotice>
  );
}

function AcceptedBanner({
  quotation,
  focusOnShow,
  onDownloadSigned,
  downloading,
}: {
  quotation: ShownQuotation;
  focusOnShow: boolean;
  onDownloadSigned: () => void;
  downloading: boolean;
}) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    if (focusOnShow) ref.current?.focus();
  }, [focusOnShow]);
  const when = quotation.acceptedAt
    ? formatInstantDateTime(quotation.acceptedAt)
    : "";
  return (
    <section
      ref={ref}
      tabIndex={-1}
      role="status"
      aria-labelledby="accepted-heading"
      className="flex items-start gap-4 rounded-2xl bg-card p-5 text-card-foreground ring-1 ring-foreground/10 outline-none sm:p-6"
    >
      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-stage-won text-lead-foreground">
        <HugeiconsIcon icon={CheckmarkCircle02Icon} strokeWidth={2} aria-hidden className="size-6" />
      </span>
      <div className="grid min-w-0 gap-3">
        <div className="grid gap-1">
          <h2 id="accepted-heading" className="text-lg font-semibold">
            Quotation accepted
          </h2>
          <p className="text-sm text-muted-foreground wrap-anywhere">
            {when ? `Accepted on ${when}` : "Accepted"}
            {quotation.signedBy ? ` by ${quotation.signedBy}.` : "."} Thank you.
            We will be in touch about the next steps.
          </p>
        </div>
        {quotation.canDownloadSigned ? (
          <Button
            type="button"
            variant="outline"
            className="w-full sm:w-fit"
            disabled={downloading}
            onClick={onDownloadSigned}
          >
            <HugeiconsIcon icon={Download04Icon} strokeWidth={2} data-icon="inline-start" />
            {downloading ? "Preparing…" : "Download signed copy"}
          </Button>
        ) : null}
      </div>
    </section>
  );
}

/**
 * The customer's page behind `/q#token=...`. It reads the token once, then shows the quotation
 * and the next step: accept and sign, or a finished message. It needs no login and uses nothing
 * from the signed-in app: its calls carry no staff token, and a failed call never refreshes a
 * login or redirects.
 */
export function PublicQuotationView() {
  const [session, setSession] = useState<Session | null>(null);

  useEffect(() => {
    // Strict mode runs this twice: the first run moves the token from the fragment into memory
    // and strips the address bar, the second finds it in memory.
    const read = () => {
      const { token, fresh } = captureQuotationToken();
      const result = readResult();
      setSession((previous) => {
        const link = (previous?.link ?? 0) + (fresh && previous ? 1 : 0);
        return previous?.token === token &&
          previous.link === link &&
          previous.result === result
          ? previous
          : { token, link, result };
      });
    };
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);

  if (!session) return <PageSkeleton />;
  // The key starts everything afresh for another link: RTK Query keeps the last answer of a hook
  // while a new one loads, which would show one quotation while Accept signs the other.
  return <OpenedQuotation key={session.link} session={session} />;
}

/** One link's page. Remounted for another link, so nothing (answer, signature, tick) carries over. */
function OpenedQuotation({ session }: { session: Session }) {
  const dispatch = useAppDispatch();
  const [justAccepted, setJustAccepted] = useState(false);
  const [downloading, setDownloading] = useState<"pdf" | "signed" | null>(null);
  const busy = useRef(false);
  const { data, error, isFetching, refetch } = useGetPublicQuotationQuery(
    session.token ? session.link : skipToken,
  );
  const refreshPayment = useCallback(() => void refetch(), [refetch]);
  const payState =
    data && (data.state === "OPEN" || data.state === "ACCEPTED")
      ? data.payment.state
      : null;
  // Only the server says "paid": after Stripe the page watches for up to a minute.
  const check = usePaymentCheck({
    returned: session.result === "done",
    settled: payState === "PAID" || (data !== undefined && payState === null),
    refresh: refreshPayment,
  });

  async function download(kind: "pdf" | "signed", number: string, version: number) {
    if (busy.current) return;
    busy.current = true;
    setDownloading(kind);
    try {
      const endpoint =
        kind === "pdf"
          ? publicQuotationApi.endpoints.openPublicPdf
          : publicQuotationApi.endpoints.openPublicSignedPdf;
      const url = await dispatch(endpoint.initiate(undefined, { track: false })).unwrap();
      const name = pdfFileName(number, version);
      downloadObjectUrl(
        url,
        kind === "signed" ? name.replace(/\.pdf$/, "-signed.pdf") : name,
      );
    } catch (failure) {
      toast.error(
        isApiError(failure)
          ? publicErrorMessage(failure)
          : "The file could not be downloaded. Try again.",
      );
    } finally {
      busy.current = false;
      setDownloading(null);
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
      <PublicNotice title="The quotation could not be loaded">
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

  if (isEnded(data)) return <EndedNotice quotation={data} />;

  const quotation = data;
  const accepted = quotation.state === "ACCEPTED";
  const validUntil = formatCalendarDay(quotation.validUntil);

  return (
    <div className="grid gap-5 sm:gap-6">
      <header className="grid gap-3">
        <p className="text-sm text-muted-foreground">
          Quotation from {quotation.seller.name}
        </p>
        <h1 className="text-3xl font-semibold tracking-tight wrap-anywhere tabular-nums">
          {quotation.number}
          {quotation.version > 1 ? (
            <span className="ms-2 text-base font-normal text-muted-foreground">
              Version {quotation.version}
            </span>
          ) : null}
        </h1>
        <div className="grid gap-0.5 text-sm">
          <p>
            Prepared for{" "}
            <span className="font-medium wrap-anywhere">{quotation.clientName}</span>
          </p>
          <p className="text-muted-foreground">
            Valid until {validUntil}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {accepted ? null : (
            <Button
              type="button"
              variant="outline"
              onClick={() =>
                document
                  .getElementById("accept")
                  ?.scrollIntoView({ block: "start" })
              }
            >
              <HugeiconsIcon icon={ArrowDown01Icon} strokeWidth={2} data-icon="inline-start" />
              Go to accept and sign
            </Button>
          )}
          <Button
            type="button"
            variant="outline"
            disabled={downloading !== null}
            onClick={() => void download("pdf", quotation.number, quotation.version)}
          >
            <HugeiconsIcon icon={Download04Icon} strokeWidth={2} data-icon="inline-start" />
            {downloading === "pdf" ? "Preparing…" : "Download PDF"}
          </Button>
        </div>
      </header>

      {accepted ? (
        <AcceptedBanner
          quotation={quotation}
          focusOnShow={justAccepted}
          downloading={downloading === "signed"}
          onDownloadSigned={() =>
            void download("signed", quotation.number, quotation.version)
          }
        />
      ) : null}

      {accepted ? (
        <PayPanel
          quotation={quotation}
          result={session.result}
          checking={check.checking}
          checkTimedOut={check.timedOut}
          onRefresh={refreshPayment}
        />
      ) : null}

      <PublicQuotationSummary quotation={quotation} />

      {session.token ? <QuotationDocumentFrame linkVersion={session.link} /> : null}

      {!accepted && quotation.statement ? (
        <section
          id="accept"
          aria-label="Accept and sign"
          className="scroll-mt-4 rounded-2xl bg-card p-5 text-card-foreground ring-1 ring-foreground/10 sm:p-6"
        >
          <AcceptQuotationForm
            seller={quotation.seller}
            statement={quotation.statement}
            showsPackages={quotation.showsPackages}
            payAfter={quotation.payment.state === "AFTER_ACCEPT"}
            onAccepted={() => {
              setJustAccepted(true);
              window.scrollTo({ top: 0 });
            }}
          />
        </section>
      ) : null}

      <ContactBlock quotation={quotation} />
    </div>
  );
}
