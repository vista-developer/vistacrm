"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import { skipToken } from "@reduxjs/toolkit/query";
import { HugeiconsIcon } from "@hugeicons/react";
import { FileAttachmentIcon } from "@hugeicons/core-free-icons";
import { toast } from "sonner";
import { ContactRoleBadges } from "@/components/contacts/ContactRoleBadges";
import { ScrollDialogContent } from "@/components/common/ScrollDialogContent";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { FieldLegend, FieldSet } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { isApiError } from "@/lib/api-error";
import {
  QUOTATION_EMAIL_MESSAGE_MAX_LENGTH,
  QUOTATION_EMAIL_SUBJECT_MAX_LENGTH,
  QUOTATION_SEND_TO_MAX,
} from "@/lib/constants";
import { pdfFileName, versionLabel } from "@/lib/quotations";
import {
  useGetQuotationQuery,
  useQuotationSendOptionsQuery,
  useSendQuotationMutation,
} from "@/store/api/quotationsApi";
import type { QuotationDetail, QuotationSendOptions } from "@/types";

type FieldKey = "contacts" | "subject" | "message";
type Errors = Partial<Record<FieldKey, string>>;

const SERVER_FIELD: Record<string, FieldKey> = {
  contactIds: "contacts",
  subject: "subject",
  message: "message",
};

function SendForm({
  quotation,
  options,
  onClose,
  onReload,
  onBusyChange,
  onDownload,
  onMarkSent,
}: {
  quotation: QuotationDetail;
  options: QuotationSendOptions;
  onClose: () => void;
  onReload: () => void;
  onBusyChange: (busy: boolean) => void;
  onDownload: () => void;
  onMarkSent: () => void;
}) {
  const uid = useId();
  const [send] = useSendQuotationMutation();
  const known = new Set(options.contacts.map((c) => c.id));
  const [selected, setSelected] = useState<string[]>(
    options.defaultContactIds.filter((id) => known.has(id)),
  );
  const [subject, setSubject] = useState(options.subject);
  const [message, setMessage] = useState(options.message);
  const [copyMe, setCopyMe] = useState(false);
  const [includeLink, setIncludeLink] = useState(true);
  const [allowPayment, setAllowPayment] = useState(options.allowPayment);
  const linkOffered = options.canLink && options.mailConfigured;
  // Payment shows only with the link, and only when the company has online payment set up.
  const paymentOffered = linkOffered && includeLink && options.onlinePayment !== "OFF";
  const [errors, setErrors] = useState<Errors>({});
  const [failure, setFailure] = useState<{ message: string; stale: boolean } | null>(
    null,
  );
  const [pending, setPending] = useState(false);
  const submitting = useRef(false);
  const label = versionLabel(quotation.number, quotation.version);
  const atLimit = selected.length >= QUOTATION_SEND_TO_MAX;

  function toggle(id: string, on: boolean) {
    setSelected((prev) =>
      on ? (prev.includes(id) ? prev : [...prev, id]) : prev.filter((x) => x !== id),
    );
    setErrors((prev) => ({ ...prev, contacts: undefined }));
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (submitting.current) return;
    setFailure(null);
    const found: Errors = {};
    if (selected.length === 0) found.contacts = "Choose at least one contact";
    if (!subject.trim()) found.subject = "Enter a subject";
    if (!message.trim()) found.message = "Enter a message";
    setErrors(found);
    if (Object.keys(found).length > 0) {
      requestAnimationFrame(() =>
        document
          .querySelector<HTMLElement>(`[data-send-field="${uid}"][aria-invalid="true"]`)
          ?.focus(),
      );
      return;
    }
    submitting.current = true;
    setPending(true);
    onBusyChange(true);
    try {
      await send({
        id: quotation.id,
        dealId: quotation.deal.id,
        updatedAt: quotation.updatedAt,
        body: {
          contactIds: selected,
          subject: subject.trim(),
          message,
          ...(copyMe ? { copyMe: true } : {}),
          ...(linkOffered ? { includeLink } : {}),
          ...(paymentOffered ? { allowPayment } : {}),
        },
      }).unwrap();
      toast.success("Quotation sent");
      onClose();
    } catch (error) {
      if (!isApiError(error)) {
        setFailure({ message: "Could not send. Try again.", stale: false });
        return;
      }
      const placed: Errors = {};
      for (const [name, messages] of Object.entries(error.fieldErrors ?? {})) {
        const key = SERVER_FIELD[name];
        if (key && messages[0]) placed[key] = messages[0];
      }
      setErrors(placed);
      setFailure(
        Object.keys(placed).length > 0
          ? null
          : {
              message: error.message,
              stale: error.status === 412 || error.status === 404 || error.status === 409,
            },
      );
    } finally {
      submitting.current = false;
      setPending(false);
      onBusyChange(false);
    }
  }

  const fileName = pdfFileName(quotation.number, quotation.version);
  const errorText = (key: FieldKey) =>
    errors[key] ? (
      <p id={`${uid}-${key}-error`} role="alert" className="text-sm text-destructive">
        {errors[key]}
      </p>
    ) : null;
  const invalid = (key: FieldKey) =>
    errors[key]
      ? {
          "aria-invalid": true as const,
          "aria-describedby": `${uid}-${key}-error`,
          "data-send-field": uid,
        }
      : {};

  if (options.contacts.length === 0) {
    return (
      <div className="grid gap-5">
        <Alert>
          <AlertDescription>
            No contact with an email that you can see on{" "}
            {quotation.deal.accountName}. Add one on the company page or ask its
            owner.
          </AlertDescription>
        </Alert>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            Close
          </Button>
        </DialogFooter>
      </div>
    );
  }

  return (
    <form onSubmit={submit} noValidate className="grid gap-5">
      {options.mailConfigured ? null : (
        <Alert>
          <AlertDescription>
            Email is not set up. Download the PDF and send it yourself, then use
            Mark as sent.
          </AlertDescription>
        </Alert>
      )}

      <FieldSet className="min-w-0 gap-2">
        <FieldLegend variant="label" className="mb-1">
          To
        </FieldLegend>
        <ul className="grid gap-2" aria-label="Contacts">
          {options.contacts.map((contact) => {
            const checked = selected.includes(contact.id);
            return (
              <li key={contact.id} className="flex items-start gap-2">
                <Checkbox
                  id={`${uid}-contact-${contact.id}`}
                  checked={checked}
                  disabled={pending || (!checked && atLimit)}
                  className="mt-0.5"
                  onCheckedChange={(on) => toggle(contact.id, on)}
                />
                <Label
                  htmlFor={`${uid}-contact-${contact.id}`}
                  className="grid min-w-0 gap-0.5 font-normal"
                >
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{contact.name}</span>
                    <ContactRoleBadges
                      isPrimary={contact.isPrimary}
                      isBillingContact={contact.isBillingContact}
                    />
                  </span>
                  <span className="text-xs break-all text-muted-foreground">
                    {contact.email}
                  </span>
                </Label>
              </li>
            );
          })}
        </ul>
        <p className="text-xs text-muted-foreground">
          Up to {QUOTATION_SEND_TO_MAX} contacts.
        </p>
        {errorText("contacts")}
      </FieldSet>

      <div className="grid gap-1.5">
        <Label htmlFor={`${uid}-subject`}>Subject</Label>
        <Input
          id={`${uid}-subject`}
          value={subject}
          maxLength={QUOTATION_EMAIL_SUBJECT_MAX_LENGTH}
          disabled={pending || !options.mailConfigured}
          {...invalid("subject")}
          onChange={(e) => {
            setSubject(e.target.value);
            setErrors((prev) => ({ ...prev, subject: undefined }));
          }}
        />
        {errorText("subject")}
      </div>

      <div className="grid gap-1.5">
        <Label htmlFor={`${uid}-message`}>Message</Label>
        <Textarea
          id={`${uid}-message`}
          rows={8}
          value={message}
          maxLength={QUOTATION_EMAIL_MESSAGE_MAX_LENGTH}
          disabled={pending || !options.mailConfigured}
          className="min-h-40"
          {...invalid("message")}
          onChange={(e) => {
            setMessage(e.target.value);
            setErrors((prev) => ({ ...prev, message: undefined }));
          }}
        />
        {errorText("message")}
      </div>

      <div className="flex items-center gap-2">
        <Checkbox
          id={`${uid}-copy`}
          checked={copyMe}
          disabled={pending || !options.mailConfigured}
          onCheckedChange={(on) => setCopyMe(on)}
        />
        <Label htmlFor={`${uid}-copy`} className="font-normal">
          Send me a copy ({options.senderEmail})
        </Label>
      </div>

      {linkOffered ? (
        <div className="flex items-start gap-3">
          <Switch
            id={`${uid}-link`}
            checked={includeLink}
            disabled={pending}
            className="mt-0.5"
            onCheckedChange={(on) => setIncludeLink(on)}
          />
          <div className="grid gap-0.5">
            <Label htmlFor={`${uid}-link`}>Include the online link</Label>
            <p className="text-xs text-muted-foreground">
              The email gets a button to view and accept the quotation.
            </p>
          </div>
        </div>
      ) : null}

      {paymentOffered ? (
        <div className="flex items-start gap-3">
          <Switch
            id={`${uid}-pay`}
            checked={allowPayment}
            disabled={pending}
            className="mt-0.5"
            onCheckedChange={(on) => setAllowPayment(on)}
          />
          <div className="grid gap-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <Label htmlFor={`${uid}-pay`}>Let the client pay online</Label>
              {options.onlinePayment === "TEST" ? (
                <Badge variant="outline">Test mode</Badge>
              ) : null}
            </div>
            <p className="text-xs text-muted-foreground">
              After the client accepts, they can pay on a secure Stripe page.
            </p>
          </div>
        </div>
      ) : null}

      <div className="flex items-center gap-2 rounded-xl bg-muted/60 px-3 py-2 text-sm">
        <HugeiconsIcon
          icon={FileAttachmentIcon}
          strokeWidth={2}
          aria-hidden
          className="size-4 shrink-0 text-muted-foreground"
        />
        <span className="min-w-0 break-all">{fileName}</span>
        <span className="ms-auto text-xs whitespace-nowrap text-muted-foreground">
          Attached
        </span>
      </div>

      <div aria-live="polite">
        {failure ? (
          <Alert variant="destructive">
            <AlertDescription className="flex flex-wrap items-center gap-3">
              {failure.message}
              {failure.stale ? (
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    onReload();
                    onClose();
                  }}
                >
                  Reload
                </Button>
              ) : null}
            </AlertDescription>
          </Alert>
        ) : null}
      </div>

      <DialogFooter>
        <Button type="button" variant="outline" disabled={pending} onClick={onClose}>
          Cancel
        </Button>
        {options.mailConfigured ? (
          <Button type="submit" disabled={pending}>
            {pending ? "Sending…" : "Send"}
          </Button>
        ) : (
          <>
            <Button type="button" variant="outline" onClick={onDownload}>
              Download PDF
            </Button>
            <Button type="button" onClick={onMarkSent}>
              Mark as sent
            </Button>
          </>
        )}
      </DialogFooter>
      <p className="sr-only">Sending {label}</p>
    </form>
  );
}

function SendBody({
  quotation,
  onClose,
  onReload,
  onBusyChange,
  onDownload,
  onMarkSent,
}: {
  quotation: QuotationDetail;
  onClose: () => void;
  onReload: () => void;
  onBusyChange: (busy: boolean) => void;
  onDownload: () => void;
  onMarkSent: () => void;
}) {
  const { data, isLoading, isFetching, isError, refetch } =
    useQuotationSendOptionsQuery(quotation.id, {
      refetchOnMountOrArgChange: true,
    });
  if (isLoading || (!data && !isError)) {
    return (
      <div
        aria-busy="true"
        aria-label="Loading send options"
        className="grid gap-3"
      >
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }
  if (!data) {
    return (
      <div className="grid gap-3">
        <Alert variant="destructive">
          <AlertDescription>
            The send options could not be loaded. Try again.
          </AlertDescription>
        </Alert>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            Close
          </Button>
          <Button
            type="button"
            variant="secondary"
            disabled={isFetching}
            onClick={() => void refetch()}
          >
            Retry
          </Button>
        </DialogFooter>
      </div>
    );
  }
  return (
    <SendForm
      quotation={quotation}
      options={data}
      onClose={onClose}
      onReload={onReload}
      onBusyChange={onBusyChange}
      onDownload={onDownload}
      onMarkSent={onMarkSent}
    />
  );
}

/**
 * "Send quotation": choose the contacts (only people of the company the sender may see), edit
 * the subject and message, and send the PDF by email. Stays mounted and is driven by `open`; the
 * body is keyed by `session`, so each opening starts fresh. Without email set up it offers the
 * PDF download and Mark as sent instead of Send. Errors show inside the dialog, which stays open.
 */
export function SendQuotationDialog({
  open,
  session,
  quotation: opened,
  onClose,
  onExited,
  onReload,
  onDownload,
  onMarkSent,
}: {
  open: boolean;
  session: number;
  /** Keep it set until `onExited`. */
  quotation: QuotationDetail | null;
  onClose: () => void;
  onExited: () => void;
  onReload: () => void;
  onDownload: () => void;
  onMarkSent: () => void;
}) {
  const [busy, setBusy] = useState(false);
  // A failed send changes the stored `updatedAt`; read the live copy so a retry sends the
  // fresh stamp, not the one captured when the dialog opened.
  const { currentData: live } = useGetQuotationQuery(opened?.id ?? skipToken);
  const quotation = live ?? opened;
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !busy) onClose();
      }}
      onOpenChangeComplete={(isOpen) => {
        if (!isOpen) onExited();
      }}
    >
      <ScrollDialogContent showCloseButton={!busy} className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>
            {quotation
              ? `Send ${versionLabel(quotation.number, quotation.version)}`
              : "Send quotation"}
          </DialogTitle>
          <DialogDescription>
            The PDF is attached. Replies go to your email.
          </DialogDescription>
        </DialogHeader>
        {quotation ? (
          <SendBody
            key={session}
            quotation={quotation}
            onClose={onClose}
            onReload={onReload}
            onBusyChange={setBusy}
            onDownload={onDownload}
            onMarkSent={onMarkSent}
          />
        ) : null}
      </ScrollDialogContent>
    </Dialog>
  );
}
