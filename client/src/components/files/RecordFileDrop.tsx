"use client";

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type ReactNode,
} from "react";
import { ACCEPT_ATTRIBUTE, photoFileName } from "@/lib/attachments";
import { cn } from "@/lib/utils";
import type { RecordFiles } from "@/hooks/useRecordFiles";

type FilePicker = {
  files: RecordFiles;
  /** Opens the file picker (several files). */
  choose: () => void;
  /** Opens the camera (phones). */
  takePhoto: () => void;
};

const FilePickerContext = createContext<FilePicker | null>(null);

/** The files of the record being shown and the ways to add some; null outside `RecordFileDrop`. */
export function useFilePicker(): FilePicker | null {
  return useContext(FilePickerContext);
}

/** React also reports drags over a dialog opened from in here, which is not the record. */
function isOutside(event: DragEvent<HTMLDivElement>) {
  return !event.currentTarget.contains(event.target as Node);
}

/** The drag goes quiet this long after its last `dragover`. */
const DRAG_IDLE_MS = 400;

/**
 * Wraps a record's Overview: drop files anywhere on it, with a "Drop to attach" cover, plus the
 * hidden file inputs the Upload button, the note box's paperclip and "Take photo" open. Without the
 * right to add (`files.canUpload`) a drop does nothing; the page itself still keeps the browser from
 * opening a dropped file. The cover follows `dragover` and times out, so nested elements cannot
 * leave it stuck the way a dragenter/dragleave counter can, and a dragged text or link (no
 * "Files" in its types) never shows it.
 */
export function RecordFileDrop({
  files,
  className,
  children,
}: {
  files: RecordFiles;
  className?: string;
  children: ReactNode;
}) {
  const { canUpload, addFiles } = files;
  const fileInput = useRef<HTMLInputElement>(null);
  const photoInput = useRef<HTMLInputElement>(null);
  const idle = useRef<number | undefined>(undefined);
  const [dragging, setDragging] = useState(false);

  useEffect(() => () => window.clearTimeout(idle.current), []);

  const picker = useMemo<FilePicker>(
    () => ({
      files,
      choose: () => fileInput.current?.click(),
      takePhoto: () => photoInput.current?.click(),
    }),
    [files],
  );

  function stopDragging() {
    window.clearTimeout(idle.current);
    setDragging(false);
  }

  function over(event: DragEvent<HTMLDivElement>) {
    if (isOutside(event)) return;
    if (!event.dataTransfer.types.includes("Files")) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = canUpload ? "copy" : "none";
    if (!canUpload) return;
    setDragging(true);
    window.clearTimeout(idle.current);
    idle.current = window.setTimeout(() => setDragging(false), DRAG_IDLE_MS);
  }

  function leave(event: DragEvent<HTMLDivElement>) {
    // Leaving the page window: no element is entered next.
    if (event.relatedTarget === null) stopDragging();
  }

  function drop(event: DragEvent<HTMLDivElement>) {
    if (isOutside(event)) return;
    if (!event.dataTransfer.types.includes("Files")) return;
    event.preventDefault();
    stopDragging();
    if (canUpload) addFiles(Array.from(event.dataTransfer.files));
  }

  return (
    <FilePickerContext.Provider value={picker}>
      <div
        className={cn("relative min-w-0", className)}
        onDragOver={over}
        onDragLeave={leave}
        onDrop={drop}
      >
        {children}
        <input
          type="file"
          ref={fileInput}
          className="hidden"
          tabIndex={-1}
          aria-hidden="true"
          accept={ACCEPT_ATTRIBUTE}
          multiple
          onChange={(event) => {
            addFiles(Array.from(event.currentTarget.files ?? []));
            event.currentTarget.value = "";
          }}
        />
        <input
          type="file"
          ref={photoInput}
          className="hidden"
          tabIndex={-1}
          aria-hidden="true"
          accept="image/jpeg"
          capture="environment"
          onChange={(event) => {
            const photos = Array.from(event.currentTarget.files ?? []).map(
              (photo) =>
                new File([photo], photoFileName(), {
                  type: photo.type,
                  lastModified: photo.lastModified,
                }),
            );
            addFiles(photos);
            event.currentTarget.value = "";
          }}
        />
        {dragging && (
          <div
            className="pointer-events-none fixed inset-4 z-40 grid place-items-center rounded-2xl border-2 border-dashed border-primary"
            aria-hidden="true"
          >
            <p className="rounded-lg bg-background px-5 py-3 text-lg font-semibold shadow-sm">
              Drop to attach
            </p>
          </div>
        )}
      </div>
    </FilePickerContext.Provider>
  );
}
