"use client";

import { HugeiconsIcon } from "@hugeicons/react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { fileKind } from "@/lib/attachments";
import type { UploadItem } from "@/hooks/useRecordFiles";

/**
 * One file on its way: name, a thin bar with the percent, "Waiting", or the error with Retry and
 * Dismiss. Once everything is sent it can no longer be cancelled. The percent is shown, never announced; the card's status line says what is done.
 */
export function UploadRow({
  item,
  canRetry,
  onRetry,
  onRemove,
}: {
  item: UploadItem;
  canRetry: boolean;
  onRetry: () => void;
  onRemove: () => void;
}) {
  const kind = fileKind(item.file.name, item.file.type);
  const saving = item.state === "sending" && item.percent >= 100;
  return (
    <li className="py-2.5">
      <div className="flex items-start gap-2">
        <HugeiconsIcon
          icon={kind.icon}
          aria-hidden="true"
          className={`mt-0.5 size-5 shrink-0 ${kind.className}`}
        />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium wrap-anywhere">{item.file.name}</p>
          {item.state === "failed" ? (
            <p role="alert" className="text-xs wrap-anywhere text-destructive">
              {item.error}
            </p>
          ) : (
            <p className="text-xs text-muted-foreground tabular-nums">
              {item.state === "queued"
                ? "Waiting"
                : saving
                  ? "Saving…"
                  : `${item.percent}%`}
            </p>
          )}
        </div>
        <div className="-my-1 -me-1.5 flex shrink-0 flex-wrap justify-end gap-1">
          {item.state === "failed" ? (
            <>
              {canRetry && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={onRetry}
                  aria-label={`Retry upload of ${item.file.name}`}
                >
                  Retry
                </Button>
              )}
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={onRemove}
                aria-label={`Dismiss upload of ${item.file.name}`}
              >
                Dismiss
              </Button>
            </>
          ) : saving ? null : (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onRemove}
              aria-label={`Cancel upload of ${item.file.name}`}
            >
              Cancel
            </Button>
          )}
        </div>
      </div>
      {item.state === "sending" && (
        <Progress
          value={item.percent}
          aria-label={`Uploading ${item.file.name}`}
          className="mt-1.5 gap-0 [&_[data-slot=progress-track]]:h-1"
        />
      )}
    </li>
  );
}
