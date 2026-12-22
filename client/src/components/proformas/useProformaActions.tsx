"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { FilePreviewDialog } from "@/components/files/FilePreviewDialog";
import { MarkProformaPaidDialog } from "@/components/proformas/MarkProformaPaidDialog";
import {
  ProformaConfirmDialog,
  type ProformaConfirmMode,
} from "@/components/proformas/ProformaConfirmDialog";
import {
  ProformaLinkDialog,
  type ProformaLinkChange,
} from "@/components/proformas/ProformaLinkDialog";
import { SendProformaDialog } from "@/components/proformas/SendProformaDialog";
import { useExitableDialog } from "@/hooks/useExitableDialog";
import { isApiError } from "@/lib/api-error";
import { clickDownload, downloadObjectUrl } from "@/lib/download";
import { proformaPdfFileName } from "@/lib/proformas";
import { useAppDispatch } from "@/store";
import {
  proformasApi,
  useCreateProformaLinkMutation,
  useUpdateProformaLinkMutation,
} from "@/store/api/proformasApi";
import type { ProformaDetail } from "@/types";

export type ProformaActions = {
  send: (proforma: ProformaDetail) => void;
  markSent: (proforma: ProformaDetail) => void;
  markPaid: (proforma: ProformaDetail) => void;
  clearPaid: (proforma: ProformaDetail) => void;
  cancel: (proforma: ProformaDetail) => void;
  remove: (proforma: ProformaDetail) => void;
  download: (proforma: ProformaDetail) => Promise<void>;
  /** Opens the PDF in an in-app preview dialog, without downloading it. */
  view: (proforma: ProformaDetail) => Promise<void>;
  downloading: boolean;
  viewing: boolean;
  /** Copies the online link to the clipboard. */
  copyLink: (proforma: ProformaDetail) => Promise<void>;
  /** Makes the first link of a sent proforma that has none. */
  createLink: (proforma: ProformaDetail) => Promise<void>;
  /** Asks first, then makes a new link; the old one stops working. */
  replaceLink: (proforma: ProformaDetail) => void;
  /** Asks first, then turns the link off. */
  turnOffLink: (proforma: ProformaDetail) => void;
  /** Turns online payment on or off for the active link. */
  setPayment: (proforma: ProformaDetail, allow: boolean) => Promise<void>;
  creatingLink: boolean;
  updatingPayment: boolean;
  /** The dialogs; render them once, anywhere in the page. */
  dialogs: ReactNode;
};

/**
 * What a person can do with one proforma: Send, Mark as sent, Mark as paid, Clear the paid mark,
 * Cancel and Delete (each a dialog), View PDF and Download PDF. Buttons follow the proforma's
 * `actions` from the server.
 */
export function useProformaActions({
  onReload,
  onDeleted,
}: {
  onReload: () => void;
  onDeleted: (proforma: ProformaDetail) => void;
}): ProformaActions {
  const dispatch = useAppDispatch();
  const sendDialog = useExitableDialog<ProformaDetail>();
  const paidDialog = useExitableDialog<ProformaDetail>();
  const confirmDialog = useExitableDialog<{
    proforma: ProformaDetail;
    mode: ProformaConfirmMode;
  }>();
  const linkDialog = useExitableDialog<{
    proforma: ProformaDetail;
    mode: ProformaLinkChange;
  }>();
  const [createLinkMutation] = useCreateProformaLinkMutation();
  const [updateLinkMutation] = useUpdateProformaLinkMutation();
  const [creatingLink, setCreatingLink] = useState(false);
  const [updatingPayment, setUpdatingPayment] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [viewing, setViewing] = useState(false);
  const [preview, setPreview] = useState<{
    file: { fileName: string; contentType: string };
    url: string;
  } | null>(null);
  const busy = useRef(false);
  const { hide: hideSend } = sendDialog;
  const { hide: hidePaid } = paidDialog;
  const { hide: hideConfirm } = confirmDialog;
  const { hide: hideLink } = linkDialog;

  // The page can stay mounted but hidden; close any dialog when it is hidden.
  useEffect(
    () => () => {
      hideSend();
      hidePaid();
      hideConfirm();
      hideLink();
    },
    [hideSend, hidePaid, hideConfirm, hideLink],
  );

  async function openPdf(proforma: ProformaDetail): Promise<string> {
    return dispatch(
      proformasApi.endpoints.openProformaPdf.initiate(proforma.id, {
        track: false,
      }),
    ).unwrap();
  }

  async function download(proforma: ProformaDetail) {
    if (busy.current) return;
    busy.current = true;
    setDownloading(true);
    try {
      downloadObjectUrl(
        await openPdf(proforma),
        proformaPdfFileName(proforma.number),
      );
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

  async function view(proforma: ProformaDetail) {
    if (busy.current) return;
    busy.current = true;
    setViewing(true);
    try {
      const url = await openPdf(proforma);
      setPreview((current) => {
        if (current) URL.revokeObjectURL(current.url);
        return {
          file: {
            fileName: proformaPdfFileName(proforma.number),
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

  async function copyLink(proforma: ProformaDetail) {
    const url = proforma.online.link?.url;
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Link copied");
    } catch {
      // Clipboard blocked (an insecure page or a denied permission).
      toast.error("Could not copy the link. Allow clipboard access and try again.");
    }
  }

  async function createLink(proforma: ProformaDetail) {
    if (busy.current) return;
    busy.current = true;
    setCreatingLink(true);
    try {
      await createLinkMutation({
        id: proforma.id,
        dealId: proforma.deal.id,
        quotationId: proforma.quotation?.id ?? null,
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

  async function setPayment(proforma: ProformaDetail, allow: boolean) {
    if (busy.current) return;
    busy.current = true;
    setUpdatingPayment(true);
    try {
      await updateLinkMutation({
        id: proforma.id,
        dealId: proforma.deal.id,
        quotationId: proforma.quotation?.id ?? null,
        body: { allowPayment: allow },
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

  const dialogs = (
    <>
      <SendProformaDialog
        open={sendDialog.open}
        session={sendDialog.session}
        proforma={sendDialog.value}
        onClose={sendDialog.hide}
        onExited={sendDialog.clear}
        onReload={onReload}
        onDownload={() => {
          if (sendDialog.value) void download(sendDialog.value);
        }}
        onMarkSent={() => {
          const current = sendDialog.value;
          sendDialog.hide();
          if (current) confirmDialog.show({ proforma: current, mode: "MARK_SENT" });
        }}
      />
      <MarkProformaPaidDialog
        open={paidDialog.open}
        session={paidDialog.session}
        proforma={paidDialog.value}
        onClose={paidDialog.hide}
        onExited={paidDialog.clear}
      />
      <ProformaConfirmDialog
        open={confirmDialog.open}
        session={confirmDialog.session}
        value={confirmDialog.value}
        onClose={confirmDialog.hide}
        onExited={confirmDialog.clear}
        onReload={onReload}
        onDeleted={onDeleted}
      />
      <ProformaLinkDialog
        open={linkDialog.open}
        session={linkDialog.session}
        value={linkDialog.value}
        onClose={linkDialog.hide}
        onExited={linkDialog.clear}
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
    send: (proforma) => sendDialog.show(proforma),
    markSent: (proforma) => confirmDialog.show({ proforma, mode: "MARK_SENT" }),
    markPaid: (proforma) => paidDialog.show(proforma),
    clearPaid: (proforma) => confirmDialog.show({ proforma, mode: "CLEAR_PAID" }),
    cancel: (proforma) => confirmDialog.show({ proforma, mode: "CANCEL" }),
    remove: (proforma) => confirmDialog.show({ proforma, mode: "DELETE" }),
    download,
    view,
    downloading,
    viewing,
    copyLink,
    createLink,
    replaceLink: (proforma) => linkDialog.show({ proforma, mode: "REPLACE" }),
    turnOffLink: (proforma) => linkDialog.show({ proforma, mode: "OFF" }),
    setPayment,
    creatingLink,
    updatingPayment,
    dialogs,
  };
}
