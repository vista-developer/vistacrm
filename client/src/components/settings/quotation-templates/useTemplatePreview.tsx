"use client";

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { FilePreviewDialog } from "@/components/files/FilePreviewDialog";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { isApiError } from "@/lib/api-error";
import { clickDownload } from "@/lib/download";
import { useAppDispatch } from "@/store";
import { quotationTemplatesApi } from "@/store/api/quotationTemplatesApi";
import type { PreviewQuotationTemplateRequest } from "@/types";

const FILE_NAME = "template-preview.pdf";
const BUSY_MESSAGE =
  "The preview could not be made right now. Try again in a minute";

/**
 * The sample PDF of the template as it is on screen, saved or not. `start` asks the server for a
 * PDF made with sample data, shows a "Making the preview…" dialog meanwhile, then opens the PDF in
 * `FilePreviewDialog` (which has Download). A busy renderer (503) shows a message with Retry; the
 * object URL is revoked when the PDF is closed or the page goes away. `dialogs` is rendered once.
 */
export function useTemplatePreview() {
  const dispatch = useAppDispatch();
  const [phase, setPhase] = useState<"idle" | "making" | "failed">("idle");
  const [message, setMessage] = useState("");
  const [file, setFile] = useState<{
    file: { fileName: string; contentType: string };
    url: string;
  } | null>(null);
  const lastRequest = useRef<PreviewQuotationTemplateRequest | null>(null);
  const token = useRef(0);
  const fileUrl = useRef<string | null>(null);

  useEffect(() => {
    fileUrl.current = file?.url ?? null;
  }, [file]);
  // Cancel what is in flight and free the PDF when the page goes away.
  useEffect(
    () => () => {
      token.current += 1;
      if (fileUrl.current) URL.revokeObjectURL(fileUrl.current);
    },
    [],
  );

  async function run(request: PreviewQuotationTemplateRequest) {
    lastRequest.current = request;
    const mine = ++token.current;
    setPhase("making");
    setMessage("");
    try {
      const url = await dispatch(
        quotationTemplatesApi.endpoints.previewQuotationTemplate.initiate(
          request,
          { track: false },
        ),
      ).unwrap();
      if (mine !== token.current) {
        URL.revokeObjectURL(url);
        return;
      }
      setPhase("idle");
      setFile((current) => {
        if (current) URL.revokeObjectURL(current.url);
        return { file: { fileName: FILE_NAME, contentType: "application/pdf" }, url };
      });
    } catch (failure) {
      if (mine !== token.current) return;
      setPhase("failed");
      setMessage(
        isApiError(failure)
          ? failure.status === 503
            ? BUSY_MESSAGE
            : failure.message
          : BUSY_MESSAGE,
      );
    }
  }

  function closeFile() {
    setFile((current) => {
      if (current) URL.revokeObjectURL(current.url);
      return null;
    });
  }

  function cancel() {
    token.current += 1;
    setPhase("idle");
  }

  const dialogs = (
    <>
      <Dialog
        open={phase !== "idle"}
        onOpenChange={(open) => {
          if (!open) cancel();
        }}
      >
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>
              {phase === "failed" ? "Preview not ready" : "Making the preview…"}
            </DialogTitle>
            <DialogDescription>
              {phase === "failed"
                ? "Nothing was saved or changed."
                : "A sample quotation is being made with this template."}
            </DialogDescription>
          </DialogHeader>
          <div aria-live="polite">
            {phase === "making" ? (
              <div aria-busy="true" aria-label="Making the preview" className="grid gap-2">
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-2/3" />
              </div>
            ) : (
              <Alert variant="destructive">
                <AlertDescription>{message}</AlertDescription>
              </Alert>
            )}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={cancel}>
              {phase === "making" ? "Cancel" : "Close"}
            </Button>
            {phase === "failed" ? (
              <Button
                type="button"
                onClick={() => {
                  if (lastRequest.current) void run(lastRequest.current);
                }}
              >
                Retry
              </Button>
            ) : null}
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <FilePreviewDialog
        preview={file}
        onClose={closeFile}
        onDownload={() => {
          if (file) {
            clickDownload(file.url, file.file.fileName);
            toast.success("Preview downloaded");
          }
        }}
      />
    </>
  );

  return { start: run, making: phase === "making", dialogs };
}
