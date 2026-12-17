"use client";

import { useEffect, useState, type RefObject } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  Call02Icon,
  Copy01Icon,
  Mail01Icon,
  Note01Icon,
  WhatsappIcon,
} from "@hugeicons/core-free-icons";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { mailtoHref, telHref, whatsappHref } from "@/lib/contact-links";
import type { LeadDetail } from "@/types";

function channels(lead: LeadDetail) {
  const phone = /^\+[1-9]\d{6,14}$/.test(lead.phoneE164 ?? "")
    ? lead.phoneE164
    : null;
  const email =
    lead.email !== null && /^[^\s@]+@[^\s@]+$/.test(lead.email)
      ? lead.email
      : null;
  return [
    phone && {
      label: "Call",
      href: telHref(phone),
      icon: Call02Icon,
      external: false,
    },
    phone && {
      label: "WhatsApp",
      href: whatsappHref(phone),
      icon: WhatsappIcon,
      external: true,
    },
    email && {
      label: "Email",
      href: mailtoHref(email),
      icon: Mail01Icon,
      external: false,
    },
  ].filter((value) => value !== null && value !== "");
}

function ContactButtons({
  lead,
  onContact,
  mobile = false,
}: {
  lead: LeadDetail;
  onContact: () => void;
  mobile?: boolean;
}) {
  return channels(lead).map(({ label, href, icon, external }) => (
    <Button
      key={label}
      variant={label === "Call" ? "default" : "outline"}
      className={
        mobile
          ? "h-11 min-w-0 flex-1 flex-col gap-0.5 px-1 text-[11px] leading-none"
          : undefined
      }
      onClick={onContact}
      nativeButton={false}
      render={
        <a
          href={href}
          target={external ? "_blank" : undefined}
          rel={external ? "noopener noreferrer" : undefined}
        />
      }
    >
      <HugeiconsIcon icon={icon} data-icon="inline-start" aria-hidden="true" />
      {label}
    </Button>
  ));
}

async function copyValue(value: string, label: string) {
  try {
    await navigator.clipboard.writeText(value);
    toast.success(`${label} copied`);
  } catch {
    toast.error(`Could not copy ${label.toLowerCase()}`);
  }
}

export function LeadContactActions({
  lead,
  onContact,
}: {
  lead: LeadDetail;
  onContact: () => void;
}) {
  return (
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-6 gap-y-2">
      <div className="flex min-w-0 flex-wrap items-center gap-x-4">
        {lead.phone && (
          <div className="flex min-w-0 items-center gap-1">
            <span className="text-sm wrap-anywhere">{lead.phone}</span>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="Copy phone number"
              onClick={() => void copyValue(lead.phone!, "Phone number")}
            >
              <HugeiconsIcon icon={Copy01Icon} />
            </Button>
            {!lead.phoneE164 && (
              <span className="text-xs text-muted-foreground">
                Check this number
              </span>
            )}
          </div>
        )}
        {lead.email && (
          <div className="flex min-w-0 items-center gap-1">
            <span className="min-w-0 text-sm wrap-anywhere">{lead.email}</span>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="Copy email address"
              onClick={() => void copyValue(lead.email!, "Email address")}
            >
              <HugeiconsIcon icon={Copy01Icon} />
            </Button>
          </div>
        )}
      </div>
      <div className="hidden shrink-0 gap-2 md:flex">
        <ContactButtons lead={lead} onContact={onContact} />
      </div>
    </div>
  );
}

function isTextField(target: EventTarget | null) {
  return (
    target instanceof HTMLElement &&
    (target.matches(
      "textarea,input:not([type=file]):not([type=checkbox]):not([type=radio])",
    ) ||
      target.isContentEditable)
  );
}

export function LeadMobileActions({
  lead,
  onContact,
  noteRef,
  showNote,
}: {
  lead: LeadDetail;
  onContact: () => void;
  noteRef: RefObject<HTMLTextAreaElement | null>;
  showNote: boolean;
}) {
  const [typing, setTyping] = useState(false);
  useEffect(() => {
    const onFocus = (event: FocusEvent) => setTyping(isTextField(event.target));
    const onBlur = (event: FocusEvent) =>
      setTyping(isTextField(event.relatedTarget));
    document.addEventListener("focusin", onFocus);
    document.addEventListener("focusout", onBlur);
    return () => {
      document.removeEventListener("focusin", onFocus);
      document.removeEventListener("focusout", onBlur);
      setTyping(false);
    };
  }, []);
  if (typing || (!showNote && channels(lead).length === 0)) return null;
  return (
    <nav
      aria-label="Lead actions"
      className="fixed inset-x-0 bottom-[calc(3.5rem+1px+env(safe-area-inset-bottom))] z-30 flex gap-1 border-t border-border bg-background px-2 py-1.5 md:hidden"
    >
      <ContactButtons lead={lead} onContact={onContact} mobile />
      {showNote && (
        <Button
          type="button"
          variant="outline"
          className="h-11 min-w-0 flex-1 flex-col gap-0.5 px-1 text-[11px] leading-none"
          onClick={() => {
            noteRef.current?.scrollIntoView({ block: "center" });
            noteRef.current?.focus({ preventScroll: true });
          }}
        >
          <HugeiconsIcon
            icon={Note01Icon}
            data-icon="inline-start"
            aria-hidden="true"
          />
          Note
        </Button>
      )}
    </nav>
  );
}
