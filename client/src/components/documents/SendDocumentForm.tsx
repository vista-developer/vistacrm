"use client";

import { YourSignatureBlock } from "@/components/profile/YourSignatureBlock";
import {
  useId,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { FileAttachmentIcon } from "@hugeicons/core-free-icons";
import { ContactRoleBadges } from "@/components/contacts/ContactRoleBadges";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DialogFooter } from "@/components/ui/dialog";
import { FieldLegend, FieldSet } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { isApiError } from "@/lib/api-error";
import {
  QUOTATION_EMAIL_MESSAGE_MAX_LENGTH,
  QUOTATION_EMAIL_SUBJECT_MAX_LENGTH,
  QUOTATION_SEND_TO_MAX,
} from "@/lib/constants";
import type {
  OnlinePaymentGateway,
  QuotationSendOptions,
  SendProformaRequest,
} from "@/types";

type FieldKey = "contacts" | "subject" | "message";
type Errors = Partial<Record<FieldKey, string>>;

const SERVER_FIELD: Record<string, FieldKey> = {
  contactIds: "contacts",
  subject: "subject",
  message: "message",
};

/** The send options of either document. Only proformas carry the online payment fields. */
export type SendFormOptions = QuotationSendOptions & {
  onlinePayment?: OnlinePaymentGateway;
  allowPayment?: boolean;
};

/**
 * The body of a "Send" dialog, shared by quotations and proformas: contacts, subject, message, a
 * copy to the sender, optional link switches, the attached file and the footer. The caller makes
 * the request in `onSend` (and shows its own success toast); a thrown API error is placed next to
 * its field, or above the footer with a Reload button when the record has gone stale. Without email
 * set up it offers Download PDF and Mark as sent instead of Send.
 */
export function SendDocumentForm({
  options,
  accountName,
  fileName,
  label,
  withLink = false,
  linkHint = "",
  paymentHint = "",
  linkLabel = "Include the online link",
  notice,
  offerCopy = true,
  markSentLabel = "Mark as sent",
  onSend,
  onClose,
  onReload,
  onBusyChange,
  onDownload,
  onMarkSent,
}: {
  /** False when the document's send route has no copy-to-sender option. */
  offerCopy?: boolean;
  /** The label of the button used when email is not set up; `onMarkSent` may be omitted with it hidden. */
  markSentLabel?: string;
  options: SendFormOptions;
  /** The company named when it has no contact with an email. */
  accountName: string;
  fileName: string;
  /** Read out by assistive technology, "Sending PI-2026-0001". */
  label: string;
  /** Show the link switch, and the "Let the client pay online" switch when the options offer it. */
  withLink?: boolean;
  /** A function is told whether the client will be able to pay online with the choices made so far. */
  linkHint?: string | ((state: { payOnline: boolean }) => string);
  paymentHint?: string;
  /** The label of the link switch. */
  linkLabel?: string;
  /**
   * Something to say above the form (for example a missing setting). A function is told whether
   * the client will be able to pay online with the choices made so far.
   */
  notice?: ReactNode | ((state: { payOnline: boolean }) => ReactNode);
  onSend: (body: SendProformaRequest) => Promise<void>;
  onClose: () => void;
  onReload: () => void;
  onBusyChange: (busy: boolean) => void;
  onDownload: () => void;
  onMarkSent?: () => void;
}) {
  const uid = useId();
  const known = new Set(options.contacts.map((c) => c.id));
  const [selected, setSelected] = useState<string[]>(
    options.defaultContactIds.filter((id) => known.has(id)),
  );
  const [subject, setSubject] = useState(options.subject);
  const [message, setMessage] = useState(options.message);
  const [copyMe, setCopyMe] = useState(false);
  const [includeLink, setIncludeLink] = useState(true);
  const [allowPayment, setAllowPayment] = useState(options.allowPayment ?? true);
  const linkOffered = withLink && options.canLink && options.mailConfigured;
  // Payment shows only with the link, and only when this amount can be taken online.
  const paymentOffered =
    linkOffered &&
    includeLink &&
    options.onlinePayment !== undefined &&
    options.onlinePayment !== "OFF";
  const [errors, setErrors] = useState<Errors>({});
  const [failure, setFailure] = useState<{
    message: string;
    stale: boolean;
  } | null>(null);
  const [pending, setPending] = useState(false);
  const submitting = useRef(false);
  const atLimit = selected.length >= QUOTATION_SEND_TO_MAX;

  function toggle(id: string, on: boolean) {
    setSelected((prev) =>
      on
        ? prev.includes(id)
          ? prev
          : [...prev, id]
        : prev.filter((x) => x !== id),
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
          .querySelector<HTMLElement>(
            `[data-send-field="${uid}"][aria-invalid="true"]`,
          )
          ?.focus(),
      );
      return;
    }
    submitting.current = true;
    setPending(true);
    onBusyChange(true);
    try {
      await onSend({
        contactIds: selected,
        subject: subject.trim(),
        message,
        ...(offerCopy && copyMe ? { copyMe: true } : {}),
        ...(linkOffered ? { includeLink } : {}),
        ...(paymentOffered ? { allowPayment } : {}),
      });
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
              stale:
                error.status === 412 ||
                error.status === 404 ||
                error.status === 409,
            },
      );
    } finally {
      submitting.current = false;
      setPending(false);
      onBusyChange(false);
    }
  }

  const errorText = (key: FieldKey) =>
    errors[key] ? (
      <p
        id={`${uid}-${key}-error`}
        role="alert"
        className="text-sm text-destructive"
      >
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
            No contact with an email that you can see on {accountName}. Add one
            on the company page or ask its owner.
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
            {onMarkSent
              ? "Email is not set up. Download the PDF and send it yourself, then use Mark as sent."
              : "Email is not set up. Download the PDF and send it yourself."}
          </AlertDescription>
        </Alert>
      )}
      {typeof notice === "function"
        ? notice({ payOnline: paymentOffered && allowPayment })
        : notice}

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

      <YourSignatureBlock />

      {offerCopy ? (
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
      ) : null}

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
            <Label htmlFor={`${uid}-link`}>{linkLabel}</Label>
            <p className="text-xs text-muted-foreground">
              {typeof linkHint === "function"
                ? linkHint({ payOnline: paymentOffered && allowPayment })
                : linkHint}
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
            <p className="text-xs text-muted-foreground">{paymentHint}</p>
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
        <Button
          type="button"
          variant="outline"
          disabled={pending}
          onClick={onClose}
        >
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
            {onMarkSent ? (
              <Button type="button" onClick={onMarkSent}>
                {markSentLabel}
              </Button>
            ) : null}
          </>
        )}
      </DialogFooter>
      <p className="sr-only">{label}</p>
    </form>
  );
}

/** What the send options query gives back (the part the loader needs). */
export type SendOptionsQuery = {
  data?: QuotationSendOptions | undefined;
  isLoading: boolean;
  isFetching: boolean;
  isError: boolean;
  refetch: () => unknown;
};

/** The loading and error states around `SendDocumentForm`; renders it once the options are in. */
export function SendOptionsGate({
  query,
  onClose,
  children,
}: {
  query: SendOptionsQuery;
  onClose: () => void;
  children: (options: QuotationSendOptions) => ReactNode;
}) {
  const { data, isLoading, isFetching, isError, refetch } = query;
  // Held only until the first fresh answer; later refetches must not rebuild a form being filled in.
  const [ready, setReady] = useState(false);
  if (!ready && data && !isFetching) setReady(true);
  // The first read on mount may be an older cached answer: hold the skeleton until it is replaced,
  // so the form never copies an old subject or message.
  if (isLoading || (!ready && isFetching) || (!data && !isError)) {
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
  return <>{children(data)}</>;
}
