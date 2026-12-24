"use client";

import { useCallback, useState } from "react";

/**
 * Open state of a list's export dialog. `show("selected")` opens it on the ticked rows.
 */
export function useExportDialog() {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<"all" | "selected">("all");
  const show = useCallback((which: "all" | "selected" = "all") => {
    setRows(which);
    setOpen(true);
  }, []);
  return { open, rows, show, onOpenChange: setOpen };
}
