"use client";

import { useId, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { toast } from "sonner";
import { ChoiceButtons } from "@/components/common/ChoiceButtons";
import { ScrollDialogContent } from "@/components/common/ScrollDialogContent";
import {
  FollowUpFields,
  followUpFieldId,
} from "@/components/follow-ups/FollowUpFields";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useCompanyTimeZone } from "@/hooks/useCompanyTimeZone";
import { useCompanyToday } from "@/hooks/useCompanyToday";
import { isApiError } from "@/lib/api-error";
import { addDays, companyParts, weekdayDay } from "@/lib/company-time";
import { NOTE_MAX_LENGTH } from "@/lib/constants";
import {
  checkFollowUpFields,
  finishHeading,
  followUpTitle,
  placeFieldErrors,
  QUICK_DAYS,
  type FollowUpFieldErrors,
  type FollowUpFieldKey,
  type FollowUpFieldValues,
} from "@/lib/follow-ups";
import { useCompleteFollowUpMutation } from "@/store/api/followUpsApi";
import type {
  CompleteFollowUpRequest,
  CompleteResult,
  FollowUpItem,
  FollowUpOutcome,
  FollowUpType,
} from "@/types";

/** "none", a quick date, or a date picked by hand. */
type NextChoice = "NONE" | "TOMORROW" | "IN_3_DAYS" | "IN_A_WEEK" | "PICK";

const NEXT_CHOICES: { value: NextChoice; label: string }[] = [
  { value: "NONE", label: "None" },
  ...QUICK_DAYS.map(({ label }, index) => ({
    value: (["TOMORROW", "IN_3_DAYS", "IN_A_WEEK"] as const)[index],
    label,
  })),
  { value: "PICK", label: "Pick a date" },
];

const FIELD_ORDER: FollowUpFieldKey[] = ["title", "date", "time"];

const LOGGED_AS: Record<FollowUpType, string> = {
  CALL: "Call logged",
  WHATSAPP: "WhatsApp message logged",
  EMAIL: "Email logged",
  MEETING: "Meeting logged",
  OTHER: "Follow-up done",
};

function daysOf(choice: NextChoice): number | null {
  if (choice === "TOMORROW") return QUICK_DAYS[0].days;
  if (choice === "IN_3_DAYS") return QUICK_DAYS[1].days;
  if (choice === "IN_A_WEEK") return QUICK_DAYS[2].days;
  return null;
}

function FinishForm({
  item,
  onClose,
  onDone,
  onBusyChange,
}: {
  item: FollowUpItem;
  onClose: () => void;
  onDone: () => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const uid = useId();
  const router = useRouter();
  const pathname = usePathname();
  const today = useCompanyToday();
  const timeZone = useCompanyTimeZone();
  const [complete] = useCompleteFollowUpMutation();
  const [body, setBody] = useState("");
  // With a next step in the plan, "Change" opens its fields; otherwise a choice of quick dates.
  const [changing, setChanging] = useState(false);
  const [choice, setChoice] = useState<NextChoice>("NONE");
  const [next, setNext] = useState<FollowUpFieldValues>({
    type: item.upNext?.type ?? item.type,
    title: item.upNext?.title ?? "",
    date: item.upNext
      ? companyParts(item.upNext.dueAt, timeZone).date
      : addDays(today, 1),
    time: "",
  });
  const [errors, setErrors] = useState<FollowUpFieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const submitting = useRef(false);

  const withPlanNext = !item.upNext && item.actions.planNext;
  const sendsNext = item.upNext ? changing : withPlanNext && choice !== "NONE";

  function change(patch: Partial<FollowUpFieldValues>) {
    setNext((prev) => ({ ...prev, ...patch }));
    setErrors((prev) => {
      const rest = { ...prev };
      for (const key of Object.keys(patch)) {
        if (key === "type") delete rest.title;
        else delete rest[key as FollowUpFieldKey];
      }
      if ("date" in patch) delete rest.time;
      return rest;
    });
  }

  function choose(value: NextChoice) {
    setChoice(value);
    setErrors({});
    const days = daysOf(value);
    if (days !== null) setNext((prev) => ({ ...prev, date: addDays(today, days) }));
  }

  function focusFirst(found: FollowUpFieldErrors) {
    const first = FIELD_ORDER.find((key) => found[key]);
    if (first) {
      requestAnimationFrame(() =>
        document.getElementById(followUpFieldId(uid, first))?.focus(),
      );
    }
  }

  async function finish(outcome?: FollowUpOutcome) {
    if (submitting.current) return;
    setFormError(null);
    if (sendsNext) {
      const found = checkFollowUpFields(next, timeZone, { checkPast: true });
      if (Object.keys(found).length > 0) {
        setErrors(found);
        focusFirst(found);
        return;
      }
    }
    setErrors({});
    const text = body.trim();
    const request: CompleteFollowUpRequest = {
      id: item.id,
      ...(outcome ? { outcome } : {}),
      ...(text && item.actions.log ? { body: text } : {}),
      ...(sendsNext
        ? {
            next: {
              type: next.type,
              ...(next.title.trim() ? { title: next.title.trim() } : {}),
              date: next.date,
              ...(next.time ? { time: next.time } : {}),
            },
          }
        : {}),
    };
    submitting.current = true;
    setPending(true);
    onBusyChange(true);
    try {
      const result = await complete(request).unwrap();
      announce(result);
      onDone();
      onClose();
    } catch (failure) {
      if (!isApiError(failure)) {
        setFormError("Could not save. Try again.");
        return;
      }
      const placed = sendsNext ? placeFieldErrors(failure.fieldErrors) : {};
      setErrors(placed);
      focusFirst(placed);
      setFormError(Object.keys(placed).length > 0 ? null : failure.message);
    } finally {
      submitting.current = false;
      setPending(false);
      onBusyChange(false);
    }
  }

  function announce(result: CompleteResult) {
    const logged = item.actions.log ? LOGGED_AS[item.type] : "Follow-up done";
    const later = result.next
      ? ` Next one ${weekdayDay(companyParts(result.next.dueAt, timeZone).date, today)}.`
      : "";
    toast.success(`${logged}.${later}`);
    // On the page of follow-ups there is no card to show the plan's last step, so say it here.
    if (result.suggestUnreachable && pathname === "/follow-ups") {
      const record = item.record;
      toast("No answer after the last follow-up", {
        action: record
          ? {
              label: "Open lead",
              onClick: () => router.push(`/leads/${record.id}`),
            }
          : undefined,
      });
    }
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (!item.actions.outcome) void finish();
      }}
      className="grid gap-4"
      noValidate
    >
      {item.actions.log ? (
        <div className="grid min-w-0 content-start gap-1.5">
          <Label htmlFor={`${uid}-body`}>
            What happened?
            <span className="font-normal text-muted-foreground">(optional)</span>
          </Label>
          <Textarea
            id={`${uid}-body`}
            data-first-field=""
            className="min-h-24"
            maxLength={NOTE_MAX_LENGTH}
            value={body}
            readOnly={pending}
            onChange={(event) => setBody(event.target.value)}
          />
        </div>
      ) : null}
      {item.upNext ? (
        <div className="grid min-w-0 gap-3">
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <p className="min-w-0 text-sm wrap-anywhere">
              <span className="text-muted-foreground">Next: </span>
              {followUpTitle(item.upNext)},{" "}
              {weekdayDay(companyParts(item.upNext.dueAt, timeZone).date, today)}
            </p>
            {changing || !item.actions.planNext ? null : (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={pending}
                onClick={() => setChanging(true)}
              >
                Change
              </Button>
            )}
          </div>
          {changing ? (
            <FollowUpFields
              uid={uid}
              values={next}
              errors={errors}
              disabled={pending}
              onChange={change}
            />
          ) : null}
        </div>
      ) : withPlanNext ? (
        <div className="grid min-w-0 gap-3">
          <div className="grid gap-1.5">
            <span className="text-sm font-medium">Next</span>
            <ChoiceButtons
              label="Next follow-up"
              options={NEXT_CHOICES}
              value={choice}
              disabled={pending}
              onChange={choose}
            />
          </div>
          {sendsNext ? (
            <FollowUpFields
              uid={uid}
              values={next}
              errors={errors}
              disabled={pending}
              onChange={change}
            />
          ) : null}
        </div>
      ) : null}
      <div aria-live="polite">
        {formError ? (
          <Alert variant="destructive">
            <AlertDescription>{formError}</AlertDescription>
          </Alert>
        ) : null}
      </div>
      <DialogFooter>
        {item.actions.outcome ? (
          <>
            <Button
              type="button"
              variant="outline"
              disabled={pending}
              onClick={() => void finish("NO_ANSWER")}
            >
              No answer
            </Button>
            <Button
              type="button"
              data-finish-primary=""
              disabled={pending}
              onClick={() => void finish("REACHED")}
            >
              Reached them
            </Button>
          </>
        ) : (
          <>
            <Button
              type="button"
              variant="outline"
              disabled={pending}
              onClick={onClose}
            >
              Cancel
            </Button>
            <Button type="submit" data-finish-primary="" disabled={pending}>
              {pending ? "Saving…" : "Mark as done"}
            </Button>
          </>
        )}
      </DialogFooter>
    </form>
  );
}

/**
 * Finish a follow-up: what happened, the next one, and how it went. With an outcome (calls and
 * messages on a lead) the two answer buttons save at once, so the usual case is the tick and one
 * click. Stays mounted and is driven by `open`; keep `item` set until `onExited`. The form is
 * keyed by `session`; a second click while saving does nothing.
 */
export function FinishFollowUpDialog({
  open,
  session,
  item,
  onClose,
  onDone,
  onExited,
}: {
  open: boolean;
  session: number;
  item: FollowUpItem | null;
  onClose: () => void;
  /** It is closed, and its tick may be gone with it: focus has to go elsewhere. */
  onDone: () => void;
  onExited: () => void;
}) {
  const [busy, setBusy] = useState(false);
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
      <ScrollDialogContent
        showCloseButton={!busy}
        initialFocus={() =>
          document.querySelector<HTMLElement>(
            "[data-first-field], [data-finish-primary]",
          )
        }
      >
        <DialogHeader>
          <DialogTitle>
            {item ? finishHeading(item.type) : "Finish follow-up"}
          </DialogTitle>
          <DialogDescription className="wrap-anywhere">
            {item?.record ? `${item.record.name} · ` : ""}
            {item ? followUpTitle(item) : ""}
          </DialogDescription>
        </DialogHeader>
        {item ? (
          <FinishForm
            key={session}
            item={item}
            onClose={onClose}
            onDone={onDone}
            onBusyChange={setBusy}
          />
        ) : null}
      </ScrollDialogContent>
    </Dialog>
  );
}
