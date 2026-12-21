"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { FilePreviewDialog } from "@/components/files/FilePreviewDialog";
import { DecideQuotationDialog, type DecideMode } from "@/components/quotations/DecideQuotationDialog";
import { DeleteQuotationDialog } from "@/components/quotations/DeleteQuotationDialog";
import { MarkSentDialog } from "@/components/quotations/MarkSentDialog";
import {
  QuotationLinkDialog,
  type LinkChange,
} from "@/components/quotations/QuotationLinkDialog";
import { SignedCopyDialog } from "@/components/quotations/SignedCopyDialog";
import { SendQuotationDialog } from "@/components/quotations/SendQuotationDialog";
import { useExitableDialog } from "@/hooks/useExitableDialog";
import { isApiError } from "@/lib/api-error";
import { clickDownload, downloadObjectUrl } from "@/lib/download";
import { pdfFileName } from "@/lib/quotations";
import { useAppDispatch } from "@/store";
import {
  quotationsApi,
  useCreateQuotationLinkMutation,
  useUpdateQuotationLinkMutation,
  useReviseQuotationMutation,
} from "@/store/api/quotationsApi";
import type { QuotationDetail } from "@/types";

export type QuotationActions = {
  send: (quotation: QuotationDetail) => void;
  markSent: (quotation: QuotationDetail) => void;
  accept: (quotation: QuotationDetail) => void;
  reject: (quotation: QuotationDetail) => void;
  remove: (quotation: QuotationDetail) => void;
  revise: (quotation: QuotationDetail) => Promise<void>;
  download: (quotation: QuotationDetail) => Promise<void>;
  /** Opens the PDF in an in-app preview dialog, without downloading it. */
  view: (quotation: QuotationDetail) => Promise<void>;
  revising: boolean;
  downloading: boolean;
  viewing: boolean;
  /** Copies the online link to the clipboard. */
  copyLink: (quotation: QuotationDetail) => Promise<void>;
  /** Makes the first link of a version that has none. */
  createLink: (quotation: QuotationDetail) => Promise<void>;
  /** Asks first, then makes a new link; the old one stops working. */
  replaceLink: (quotation: QuotationDetail) => void;
  /** Asks first, then turns the link off. */
  turnOffLink: (quotation: QuotationDetail) => void;
  /** Opens the add or replace dialog for the signed paper copy. */
  addSignedCopy: (quotation: QuotationDetail) => void;
  /** Downloads the signed PDF, or the uploaded signed copy. */
  downloadSigned: (quotation: QuotationDetail) => Promise<void>;
  /** Shows the signed PDF, or the uploaded signed copy, in the preview dialog. */
  viewSigned: (quotation: QuotationDetail) => Promise<void>;
  /** Turns online payment on or off for the active link. */
  setPayment: (quotation: QuotationDetail, allow: boolean) => Promise<void>;
  creatingLink: boolean;
  downloadingSigned: boolean;
  viewingSigned: boolean;
  updatingPayment: boolean;
  /** The dialogs; render them once, anywhere in the page. */
  dialogs: ReactNode;
};

/**
 * What a person can do with one quotation: Send, Mark as sent, Accept, Reject, Delete (each a
 * dialog), Revise and Download PDF. The page and the deal's Quotations tab share it, so both
 * behave the same. Buttons follow the quotation's `actions` from the server.
 */
export function useQuotationActions({
  onReload,
  onDeleted,
}: {
  onReload: () => void;
  onDeleted: (quotation: QuotationDetail) => void;
}): QuotationActions {
  const router = useRouter();
  const dispatch = useAppDispatch();
  const [reviseMutation] = useReviseQuotationMutation();
  const sendDialog = useExitableDialog<QuotationDetail>();
  const markSentDialog = useExitableDialog<QuotationDetail>();
  const decideDialog = useExitableDialog<{
    quotation: QuotationDetail;
    mode: DecideMode;
  }>();
  const deleteDialog = useExitableDialog<QuotationDetail>();
  const linkDialog = useExitableDialog<{
    quotation: QuotationDetail;
    mode: LinkChange;
  }>();
  const signedCopyDialog = useExitableDialog<QuotationDetail>();
  const [createLinkMutation] = useCreateQuotationLinkMutation();
  const [creatingLink, setCreatingLink] = useState(false);
  const [downloadingSigned, setDownloadingSigned] = useState(false);
  const [viewingSigned, setViewingSigned] = useState(false);
  const [updatingPayment, setUpdatingPayment] = useState(false);
  const [updateLinkMutation] = useUpdateQuotationLinkMutation();
  const [revising, setRevising] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [viewing, setViewing] = useState(false);
  const [preview, setPreview] = useState<{
    file: { fileName: string; contentType: string };
    url: string;
  } | null>(null);
  const busy = useRef(false);
  const { hide: hideSend } = sendDialog;
  const { hide: hideMarkSent } = markSentDialog;
  const { hide: hideDecide } = decideDialog;
  const { hide: hideDelete } = deleteDialog;
  const { hide: hideLink } = linkDialog;
  const { hide: hideSignedCopy } = signedCopyDialog;

  // The page can stay mounted but hidden; close any dialog when it is hidden.
  useEffect(
    () => () => {
      hideSend();
      hideMarkSent();
      hideDecide();
      hideDelete();
      hideLink();
      hideSignedCopy();
    },
    [hideSend, hideMarkSent, hideDecide, hideDelete, hideLink, hideSignedCopy],
  );

  async function download(quotation: QuotationDetail) {
    if (busy.current) return;
    busy.current = true;
    setDownloading(true);
    try {
      const url = await dispatch(
        quotationsApi.endpoints.openQuotationPdf.initiate(quotation.id, {
          track: false,
        }),
      ).unwrap();
      downloadObjectUrl(url, pdfFileName(quotation.number, quotation.version));
    } catch (failure) {
      toast.error(
        isApiError(failure)
          ? failure.message
          : "The PDF could not be downloaded. Try again.",
      );
    } finally {
      busy.current = false;
      setDownloading(false);
    }
  }

  function closePreview() {
    setPreview((current) => {
      if (current) URL.revokeObjectURL(current.url);
      return null;
    });
  }

  // Revoke the object URL when the page goes away with the preview still open.
  const previewRef = useRef<string | null>(null);
  useEffect(() => {
    previewRef.current = preview?.url ?? null;
  }, [preview]);
  useEffect(
    () => () => {
      if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    },
    [],
  );

  async function view(quotation: QuotationDetail) {
    if (busy.current) return;
    busy.current = true;
    setViewing(true);
    try {
      const url = await dispatch(
        quotationsApi.endpoints.openQuotationPdf.initiate(quotation.id, {
          track: false,
        }),
      ).unwrap();
      setPreview((current) => {
        if (current) URL.revokeObjectURL(current.url);
        return {
          file: {
            fileName: pdfFileName(quotation.number, quotation.version),
            contentType: "application/pdf",
          },
          url,
        };
      });
    } catch (failure) {
      toast.error(
        isApiError(failure)
          ? failure.message
          : "The PDF could not be opened. Try again.",
      );
    } finally {
      busy.current = false;
      setViewing(false);
    }
  }

  async function copyLink(quotation: QuotationDetail) {
    const url = quotation.online.link?.url;
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Link copied");
    } catch {
      // Clipboard blocked (an insecure page or a denied permission).
      toast.error("Could not copy the link. Allow clipboard access and try again.");
    }
  }

  async function createLink(quotation: QuotationDetail) {
    if (busy.current) return;
    busy.current = true;
    setCreatingLink(true);
    try {
      await createLinkMutation({
        id: quotation.id,
        dealId: quotation.deal.id,
      }).unwrap();
      toast.success("Link made");
    } catch (failure) {
      toast.error(
        isApiError(failure)
          ? failure.message
          : "Could not make the link. Try again.",
      );
    } finally {
      busy.current = false;
      setCreatingLink(false);
    }
  }

  async function downloadSigned(quotation: QuotationDetail) {
    if (busy.current) return;
    busy.current = true;
    setDownloadingSigned(true);
    try {
      const url = await dispatch(
        quotationsApi.endpoints.openSignedCopy.initiate(quotation.id, {
          track: false,
        }),
      ).unwrap();
      downloadObjectUrl(
        url,
        quotation.online.signedFile?.fileName ??
          pdfFileName(quotation.number, quotation.version).replace(
            /\.pdf$/,
            "-signed.pdf",
          ),
      );
    } catch (failure) {
      toast.error(
        isApiError(failure)
          ? failure.message
          : "The signed copy could not be downloaded. Try again.",
      );
    } finally {
      busy.current = false;
      setDownloadingSigned(false);
    }
  }

  async function viewSigned(quotation: QuotationDetail) {
    if (busy.current) return;
    busy.current = true;
    setViewingSigned(true);
    try {
      const url = await dispatch(
        quotationsApi.endpoints.openSignedCopy.initiate(quotation.id, {
          track: false,
        }),
      ).unwrap();
      const fileName =
        quotation.online.signedFile?.fileName ??
        pdfFileName(quotation.number, quotation.version).replace(
          /\.pdf$/,
          "-signed.pdf",
        );
      const ext = fileName.split(".").pop()?.toLowerCase();
      const contentType =
        ext === "png"
          ? "image/png"
          : ext === "jpg" || ext === "jpeg"
            ? "image/jpeg"
            : "application/pdf";
      setPreview((current) => {
        if (current) URL.revokeObjectURL(current.url);
        return { file: { fileName, contentType }, url };
      });
    } catch (failure) {
      toast.error(
        isApiError(failure)
          ? failure.message
          : "The signed copy could not be opened. Try again.",
      );
    } finally {
      busy.current = false;
      setViewingSigned(false);
    }
  }

  async function setPayment(quotation: QuotationDetail, allow: boolean) {
    if (busy.current) return;
    busy.current = true;
    setUpdatingPayment(true);
    try {
      await updateLinkMutation({
        id: quotation.id,
        dealId: quotation.deal.id,
        allowPayment: allow,
      }).unwrap();
      toast.success(allow ? "Online payment is on" : "Online payment is off");
    } catch (failure) {
      toast.error(
        isApiError(failure)
          ? failure.message
          : "Could not change online payment. Try again.",
      );
    } finally {
      busy.current = false;
      setUpdatingPayment(false);
    }
  }

  async function revise(quotation: QuotationDetail) {
    if (busy.current) return;
    busy.current = true;
    setRevising(true);
    try {
      const created = await reviseMutation({
        id: quotation.id,
        dealId: quotation.deal.id,
      }).unwrap();
      toast.success(`Version ${created.version} created`);
      router.push(`/quotations/${created.id}`);
    } catch (failure) {
      toast.error(
        isApiError(failure)
          ? failure.message
          : "Could not create a new version. Try again.",
      );
    } finally {
      busy.current = false;
      setRevising(false);
    }
  }

  const dialogs = (
    <>
      <SendQuotationDialog
        open={sendDialog.open}
        session={sendDialog.session}
        quotation={sendDialog.value}
        onClose={sendDialog.hide}
        onExited={sendDialog.clear}
        onReload={onReload}
        onDownload={() => {
          if (sendDialog.value) void download(sendDialog.value);
        }}
        onMarkSent={() => {
          const current = sendDialog.value;
          sendDialog.hide();
          if (current) markSentDialog.show(current);
        }}
      />
      <MarkSentDialog
        open={markSentDialog.open}
        session={markSentDialog.session}
        quotation={markSentDialog.value}
        onClose={markSentDialog.hide}
        onExited={markSentDialog.clear}
        onReload={onReload}
      />
      <DecideQuotationDialog
        open={decideDialog.open}
        session={decideDialog.session}
        value={decideDialog.value}
        onClose={decideDialog.hide}
        onExited={decideDialog.clear}
        onReload={onReload}
      />
      <DeleteQuotationDialog
        open={deleteDialog.open}
        session={deleteDialog.session}
        quotation={deleteDialog.value}
        onClose={deleteDialog.hide}
        onExited={deleteDialog.clear}
        onDeleted={onDeleted}
      />
      <QuotationLinkDialog
        open={linkDialog.open}
        session={linkDialog.session}
        value={linkDialog.value}
        onClose={linkDialog.hide}
        onExited={linkDialog.clear}
      />
      <SignedCopyDialog
        open={signedCopyDialog.open}
        session={signedCopyDialog.session}
        quotation={signedCopyDialog.value}
        onClose={signedCopyDialog.hide}
        onExited={signedCopyDialog.clear}
      />
      <FilePreviewDialog
        preview={preview}
        onClose={closePreview}
        onDownload={() => {
          if (preview) clickDownload(preview.url, preview.file.fileName);
        }}
      />
    </>
  );

  return {
    send: (quotation) => sendDialog.show(quotation),
    markSent: (quotation) => markSentDialog.show(quotation),
    accept: (quotation) => decideDialog.show({ quotation, mode: "ACCEPTED" }),
    reject: (quotation) => decideDialog.show({ quotation, mode: "REJECTED" }),
    remove: (quotation) => deleteDialog.show(quotation),
    revise,
    copyLink,
    createLink,
    replaceLink: (quotation) => linkDialog.show({ quotation, mode: "REPLACE" }),
    turnOffLink: (quotation) => linkDialog.show({ quotation, mode: "OFF" }),
    addSignedCopy: (quotation) => signedCopyDialog.show(quotation),
    downloadSigned,
    viewSigned,
    setPayment,
    creatingLink,
    downloadingSigned,
    viewingSigned,
    updatingPayment,
    download,
    view,
    revising,
    downloading,
    viewing,
    dialogs,
  };
}
