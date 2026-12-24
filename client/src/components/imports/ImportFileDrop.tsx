"use client";

import { useRef, useState, type DragEvent } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { File01Icon, FileUploadIcon } from "@hugeicons/core-free-icons";
import { Button } from "@/components/ui/button";
import {
  FORMAT_LABEL,
  IMPORT_ACCEPT,
  fileSizeText,
  importFileType,
} from "@/lib/imports";
import { cn } from "@/lib/utils";

/**
 * The file area of the import: drop a file on it or choose one. One file; a second drop replaces
 * the first. The choice is reported as it is; the caller checks its type and size and says so.
 */
export function ImportFileDrop({
  file,
  onChoose,
  disabled,
  describedBy,
}: {
  file: File | null;
  onChoose: (file: File) => void;
  disabled?: boolean;
  describedBy?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const type = file ? importFileType(file.name) : null;

  function accept(files: FileList | null | undefined) {
    const first = files?.[0];
    if (first) onChoose(first);
  }

  function onDragOver(event: DragEvent<HTMLDivElement>) {
    if (!event.dataTransfer.types.includes("Files")) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = disabled ? "none" : "copy";
    if (!disabled) setOver(true);
  }

  function onDrop(event: DragEvent<HTMLDivElement>) {
    if (!event.dataTransfer.types.includes("Files")) return;
    event.preventDefault();
    setOver(false);
    if (!disabled) accept(event.dataTransfer.files);
  }

  return (
    <div
      onDragOver={onDragOver}
      onDragLeave={() => setOver(false)}
      onDrop={onDrop}
      className={cn(
        "flex flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed bg-muted/40 px-4 py-8 text-center transition-colors",
        over ? "border-primary bg-muted" : "border-transparent",
      )}
    >
      <HugeiconsIcon
        icon={file ? File01Icon : FileUploadIcon}
        strokeWidth={1.5}
        aria-hidden
        className="size-9 text-muted-foreground"
      />
      {file ? (
        <div className="flex min-w-0 max-w-full flex-col gap-0.5">
          <p className="text-sm font-medium wrap-anywhere">{file.name}</p>
          <p className="text-xs text-muted-foreground tabular-nums">
            {type ? FORMAT_LABEL[type === "csv" ? "CSV" : "XLSX"] : "Unknown type"} ·{" "}
            {fileSizeText(file.size)}
          </p>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">
          Drop a CSV or Excel (.xlsx) file, or choose one
        </p>
      )}
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="max-md:h-11"
        disabled={disabled}
        aria-describedby={describedBy}
        onClick={() => input.current?.click()}
      >
        {file ? "Choose another file" : "Choose file"}
      </Button>
      <input
        ref={input}
        type="file"
        className="hidden"
        tabIndex={-1}
        aria-hidden="true"
        accept={IMPORT_ACCEPT}
        onChange={(event) => {
          accept(event.currentTarget.files);
          event.currentTarget.value = "";
        }}
      />
    </div>
  );
}
