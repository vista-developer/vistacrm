"use client";

import {
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type RefObject,
} from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  Attachment01Icon,
  MoreHorizontalIcon,
} from "@hugeicons/core-free-icons";
import { ContentSurface } from "@/components/layout/ContentSurface";
import { ListPagination } from "@/components/common/ListPagination";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { isApiError } from "@/lib/api-error";
import { NOTE_MAX_LENGTH } from "@/lib/constants";
import { relativeTime } from "@/lib/relative-time";
import {
  useAddLeadNoteMutation,
  useDeleteLeadNoteMutation,
  useListLeadNotesQuery,
  useUpdateLeadNoteMutation,
} from "@/store/api/leadNotesApi";
import type { LeadNote } from "@/types";

function errorText(error: unknown, fallback: string) {
  return isApiError(error)
    ? (error.fieldErrors?.body?.[0] ?? error.message)
    : fallback;
}

function submitWithShortcut(event: KeyboardEvent<HTMLTextAreaElement>) {
  if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
    event.preventDefault();
    event.currentTarget.form?.requestSubmit();
  }
}

export function LeadNotes({
  leadId,
  addNote,
  onAttach,
  noteRef,
  embedded = false,
}: {
  leadId: string;
  addNote: boolean;
  onAttach?: () => void;
  noteRef: RefObject<HTMLTextAreaElement | null>;
  embedded?: boolean;
}) {
  const headingId = useId();
  const [limit, setLimit] = useState(20);
  const [page, setPage] = useState(1);
  const { data, isFetching, isError, refetch } = useListLeadNotesQuery({
    leadId,
    page,
    limit,
  });
  const [draft, setDraft] = useState("");
  const [edit, setEdit] = useState<{ id: string; body: string } | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [draftError, setDraftError] = useState("");
  const [editError, setEditError] = useState("");
  const [deleteError, setDeleteError] = useState("");
  const [status, setStatus] = useState("");
  const [add, { isLoading: adding }] = useAddLeadNoteMutation();
  const [update, { isLoading: updating }] = useUpdateLeadNoteMutation();
  const [remove, { isLoading: deleting }] = useDeleteLeadNoteMutation();
  const heading = useRef<HTMLHeadingElement>(null);
  const actionButton = useRef<HTMLButtonElement | null>(null);
  useEffect(
    () => () => {
      setDeleteId(null);
      setEdit(null);
    },
    [],
  );

  async function addNoteFromDraft(event: FormEvent) {
    event.preventDefault();
    if (!draft.trim() || adding) return;
    setDraftError("");
    setStatus("Saving note");
    try {
      await add({ leadId, body: draft }).unwrap();
      setDraft("");
      setStatus("Note added");
      setPage(1);
    } catch (error) {
      setDraftError(errorText(error, "Could not save the note. Try again."));
      setStatus("");
    }
  }

  function closeEdit() {
    setEdit(null);
    requestAnimationFrame(() => actionButton.current?.focus());
  }

  async function saveEdit(event: FormEvent) {
    event.preventDefault();
    if (!edit?.body.trim() || updating) return;
    setEditError("");
    setStatus("Saving note");
    try {
      await update({ leadId, noteId: edit.id, body: edit.body }).unwrap();
      closeEdit();
      setStatus("Note updated");
    } catch (error) {
      setEditError(errorText(error, "Could not save the changes. Try again."));
      setStatus("");
    }
  }

  async function deleteNote() {
    if (!deleteId || deleting) return;
    setDeleteError("");
    try {
      await remove({ leadId, noteId: deleteId }).unwrap();
      setDeleteId(null);
      setStatus("Note deleted");
      if (page > 1 && data?.items.length === 1) setPage(page - 1);
      requestAnimationFrame(() => heading.current?.focus());
    } catch (error) {
      setDeleteError(errorText(error, "Could not delete the note. Try again."));
    }
  }

  function startEdit(note: LeadNote) {
    setEditError("");
    setEdit({ id: note.id, body: note.body });
  }

  return (
    <ContentSurface
      aria-labelledby={headingId}
      className={
        embedded ? "min-w-0 rounded-none p-0 ring-0 sm:p-0" : "min-w-0"
      }
    >
      <h2
        id={headingId}
        className="text-lg font-semibold tracking-tight"
        tabIndex={-1}
        ref={heading}
      >
        Notes
      </h2>
      {addNote && (
        <form onSubmit={addNoteFromDraft} className="mt-3 grid gap-2">
          <Textarea
            ref={noteRef}
            id="lead-note-draft"
            aria-label="Write a note"
            placeholder="Write a note…"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={submitWithShortcut}
            maxLength={NOTE_MAX_LENGTH}
            readOnly={adding}
            rows={3}
          />
          {draftError && (
            <p role="alert" className="text-sm text-destructive">
              {draftError}
            </p>
          )}
          <div className="flex items-center justify-between gap-2">
            {onAttach ? (
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label="Attach files to lead"
                onClick={onAttach}
              >
                <HugeiconsIcon icon={Attachment01Icon} />
              </Button>
            ) : (
              <span />
            )}
            <Button type="submit" size="sm" disabled={!draft.trim() || adding}>
              {adding ? "Saving…" : "Add note"}
            </Button>
          </div>
        </form>
      )}
      <div className="sr-only" role="status">
        {status}
      </div>
      {isError ? (
        <div className="mt-4 flex flex-wrap items-start gap-2">
          <Alert variant="destructive">
            <AlertDescription>Could not load notes.</AlertDescription>
          </Alert>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void refetch()}
          >
            Retry
          </Button>
        </div>
      ) : !data ? (
        <Skeleton className="mt-4 h-16 w-full" aria-label="Loading notes" />
      ) : data.items.length === 0 ? (
        <p className="mt-4 text-sm text-muted-foreground">No notes yet</p>
      ) : (
        <ol className="mt-2 divide-y divide-border/60">
          {data.items.map((note) => (
            <li key={note.id} className="min-w-0 py-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-medium wrap-anywhere">
                    {note.author.name}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    <time
                      dateTime={note.createdAt}
                      title={new Date(note.createdAt).toLocaleString()}
                    >
                      {relativeTime(note.createdAt)}
                    </time>
                    {note.editedAt && (
                      <span title={new Date(note.editedAt).toLocaleString()}>
                        {" "}
                        · edited
                      </span>
                    )}
                  </p>
                </div>
                {(note.actions.edit || note.actions.delete) && (
                  <DropdownMenu>
                    <DropdownMenuTrigger
                      render={
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Actions for note by ${note.author.name}`}
                          onFocus={(event) => {
                            actionButton.current = event.currentTarget;
                          }}
                        />
                      }
                    >
                      <HugeiconsIcon icon={MoreHorizontalIcon} />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      {note.actions.edit && (
                        <DropdownMenuItem onClick={() => startEdit(note)}>
                          Edit
                        </DropdownMenuItem>
                      )}
                      {note.actions.delete && (
                        <DropdownMenuItem
                          variant="destructive"
                          onClick={() => {
                            setDeleteError("");
                            setDeleteId(note.id);
                          }}
                        >
                          Delete
                        </DropdownMenuItem>
                      )}
                    </DropdownMenuContent>
                  </DropdownMenu>
                )}
              </div>
              {edit?.id === note.id ? (
                <form className="mt-2 grid gap-2" onSubmit={saveEdit}>
                  <Textarea
                    aria-label="Edit note"
                    ref={(field) => {
                      if (field && !field.contains(document.activeElement))
                        field.focus();
                    }}
                    value={edit.body}
                    onChange={(event) =>
                      setEdit({ id: note.id, body: event.target.value })
                    }
                    onKeyDown={submitWithShortcut}
                    maxLength={NOTE_MAX_LENGTH}
                    readOnly={updating}
                  />
                  {editError && (
                    <p role="alert" className="text-sm text-destructive">
                      {editError}
                    </p>
                  )}
                  <div className="flex justify-end gap-2">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={updating}
                      onClick={closeEdit}
                    >
                      Cancel
                    </Button>
                    <Button
                      type="submit"
                      size="sm"
                      disabled={!edit.body.trim() || updating}
                    >
                      {updating ? "Saving…" : "Save"}
                    </Button>
                  </div>
                </form>
              ) : (
                <p className="mt-2 text-sm leading-relaxed whitespace-pre-wrap wrap-anywhere">
                  {note.body}
                </p>
              )}
            </li>
          ))}
        </ol>
      )}
      {data &&
        data.total > limit &&
        (limit < 100 ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={isFetching}
            onClick={() => setLimit((value) => Math.min(value + 20, 100))}
          >
            Show older notes
          </Button>
        ) : (
          <ListPagination
            page={data.page}
            total={data.total}
            limit={data.limit}
            isFetching={isFetching}
            onPageChange={setPage}
          />
        ))}
      <AlertDialog
        open={deleteId !== null}
        onOpenChange={(open) => {
          if (!open && !deleting) setDeleteId(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this note?</AlertDialogTitle>
            <AlertDialogDescription>
              The note will be permanently deleted.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {deleteError && (
            <p role="alert" className="text-sm text-destructive">
              {deleteError}
            </p>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <Button
              type="button"
              variant="destructive"
              disabled={deleting}
              onClick={() => void deleteNote()}
            >
              {deleting ? "Deleting…" : "Delete note"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </ContentSurface>
  );
}
