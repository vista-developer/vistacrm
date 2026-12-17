"use client";

import {
  useId,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type RefObject,
} from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { Attachment01Icon } from "@hugeicons/core-free-icons";
import { useFilePicker } from "@/components/files/RecordFileDrop";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { isApiError } from "@/lib/api-error";
import { ACTIVITY_ICON } from "@/lib/activities";
import { NOTE_MAX_LENGTH } from "@/lib/constants";
import { useAddActivityMutation } from "@/store/api/activitiesApi";
import type { ActivityType, ReassignEntity } from "@/types";

type LoggedType = Exclude<ActivityType, "NOTE">;

const LOG_BUTTONS: { type: LoggedType; label: string }[] = [
  { type: "CALL", label: "Call" },
  { type: "WHATSAPP", label: "WhatsApp" },
  { type: "MEETING", label: "Meeting" },
  { type: "EMAIL", label: "Email" },
];

function submitWithShortcut(event: KeyboardEvent<HTMLTextAreaElement>) {
  if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
    event.preventDefault();
    event.currentTarget.form?.requestSubmit();
  }
}

/**
 * The note box and the buttons to log a call, meeting or email. The draft stays when saving
 * fails; Ctrl or Cmd plus Enter adds the note. The paperclip shows inside a record's file drop area: it adds files to the record, not to the note.
 */
export function ActivityComposer({
  entity,
  recordId,
  noteRef,
  onLog,
}: {
  entity: ReassignEntity;
  recordId: string;
  noteRef?: RefObject<HTMLTextAreaElement | null>;
  onLog: (type: LoggedType) => void;
}) {
  const id = useId();
  const picker = useFilePicker();
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [add, { isLoading: adding }] = useAddActivityMutation();

  async function addNote(event: FormEvent) {
    event.preventDefault();
    if (!draft.trim() || adding) return;
    setError("");
    setStatus("Saving note");
    try {
      await add({ entity, recordId, type: "NOTE", body: draft }).unwrap();
      setDraft("");
      setStatus("Note added");
    } catch (failure) {
      setError(
        isApiError(failure)
          ? (failure.fieldErrors?.body?.[0] ?? failure.message)
          : "Could not save the note. Try again.",
      );
      setStatus("");
    }
  }

  return (
    <form onSubmit={addNote} className="@container grid gap-2">
      <Textarea
        ref={noteRef}
        id={`${id}-note`}
        aria-label="Write a note"
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        placeholder="Write a note…"
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={submitWithShortcut}
        maxLength={NOTE_MAX_LENGTH}
        readOnly={adding}
        rows={3}
      />
      {error && (
        <p id={`${id}-error`} role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {picker?.files.canUpload && (
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label="Attach files"
            onClick={picker.choose}
          >
            <HugeiconsIcon icon={Attachment01Icon} />
          </Button>
        )}
        {/* One row where there is room; below the note's own buttons where there is not. */}
        <div
          role="group"
          aria-label="Log an activity"
          className="order-last flex basis-full flex-wrap items-center gap-1.5 @lg:order-none @lg:basis-auto"
        >
          <span className="text-xs text-muted-foreground">Log</span>
          {LOG_BUTTONS.map(({ type, label }) => (
            <Button
              key={type}
              type="button"
              variant="outline"
              size="sm"
              aria-label={`Log ${label.toLowerCase()}`}
              onClick={() => onLog(type)}
            >
              <HugeiconsIcon
                icon={ACTIVITY_ICON[type]}
                strokeWidth={2}
                data-icon="inline-start"
              />
              {label}
            </Button>
          ))}
        </div>
        <Button
          type="submit"
          size="sm"
          className="ms-auto"
          disabled={!draft.trim() || adding}
        >
          {adding ? "Saving…" : "Add note"}
        </Button>
      </div>
      <div className="sr-only" role="status">
        {status}
      </div>
    </form>
  );
}
