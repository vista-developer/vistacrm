"use client";

import Link from "next/link";
import { HugeiconsIcon } from "@hugeicons/react";
import { MoreHorizontalIcon } from "@hugeicons/core-free-icons";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { entityHref } from "@/lib/activities";
import { fileKind, formatBytes } from "@/lib/attachments";
import { FOLLOW_UP_RECORD_NOUN } from "@/lib/follow-ups";
import { relativeTime } from "@/lib/relative-time";
import type { FileEntity, RecordFile } from "@/types";

/**
 * One file: coloured type icon, the name (opens a preview or downloads), and under it size, who
 * and when. A file added to another record also says where, as a link. The menu follows `actions`.
 */
export function FileRow({
  file,
  here,
  opening,
  onOpen,
  onRename,
  onDelete,
  openRef,
}: {
  file: RecordFile;
  /** The record whose card this is. */
  here: { entity: FileEntity; id: string };
  opening: boolean;
  onOpen: (download: boolean) => void;
  onRename: () => void;
  onDelete: () => void;
  openRef: (node: HTMLButtonElement | null) => void;
}) {
  const kind = fileKind(file.fileName, file.contentType);
  // Work files live on the work itself; nothing else shows them.
  const homeEntity = file.home.entity;
  const home =
    homeEntity === "SERVICE_CYCLES" ? null : { ...file.home, entity: homeEntity };
  const elsewhere =
    home !== null && (home.entity !== here.entity || home.id !== here.id);
  return (
    <li className="flex items-start gap-2 py-2.5">
      <HugeiconsIcon
        icon={kind.icon}
        aria-hidden="true"
        className={`mt-0.5 size-5 shrink-0 ${kind.className}`}
      />
      <div className="min-w-0 flex-1">
        <Button
          ref={openRef}
          type="button"
          variant="link"
          className="h-auto justify-start p-0 max-md:min-h-11 text-start text-sm font-medium whitespace-normal wrap-anywhere"
          aria-label={`${file.previewable ? "Preview" : "Download"} ${file.fileName}`}
          aria-busy={opening}
          onClick={() => onOpen(false)}
        >
          {file.fileName}
        </Button>
        <p className="text-xs leading-relaxed wrap-anywhere text-muted-foreground">
          {formatBytes(file.byteSize)} · {file.uploadedBy.name} ·{" "}
          <time
            dateTime={file.createdAt}
            title={new Date(file.createdAt).toLocaleString()}
            className="whitespace-nowrap"
          >
            {relativeTime(file.createdAt)}
          </time>
        </p>
        {home && elsewhere && (
          <p className="text-xs wrap-anywhere text-muted-foreground">
            {home.entity === "LEADS" ? "from" : "on"} the{" "}
            {FOLLOW_UP_RECORD_NOUN[home.entity]}{" "}
            <Link
              href={entityHref(home.entity, home.id)}
              className="font-medium text-foreground underline underline-offset-4"
            >
              {home.name}
            </Link>
          </p>
        )}
      </div>
      <div className="-my-1 -me-1.5 shrink-0">
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                className="max-md:size-11"
                aria-label={`Actions for ${file.fileName}`}
              />
            }
          >
            <HugeiconsIcon icon={MoreHorizontalIcon} />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onClick={() => onOpen(true)}>
              Download
            </DropdownMenuItem>
            {file.actions.rename && (
              <DropdownMenuItem onClick={onRename}>Rename</DropdownMenuItem>
            )}
            {file.actions.delete && (
              <DropdownMenuItem variant="destructive" onClick={onDelete}>
                Delete
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </li>
  );
}
