"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

/**
 * Guards leaving a page with unsaved edits. While `dirty`, closing the tab asks the browser to
 * confirm, and a click on an in-app link is held back: `open` turns true so the page can show
 * `UnsavedChangesDialog`, and `discard` follows the link afterwards. The browser's Back button
 * is not held back. UX only; nothing here protects data.
 */
export function useUnsavedChangesGuard(dirty: boolean) {
  const router = useRouter();
  const [target, setTarget] = useState<string | null>(null);

  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    // Capture phase on the document, so it runs before the link's own handler.
    const onClick = (event: MouseEvent) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      )
        return;
      const anchor = (event.target as Element | null)?.closest?.(
        "a[href]",
      ) as HTMLAnchorElement | null;
      if (!anchor || anchor.target === "_blank" || anchor.hasAttribute("download"))
        return;
      const url = new URL(anchor.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      if (
        url.pathname === window.location.pathname &&
        url.search === window.location.search
      )
        return;
      event.preventDefault();
      event.stopPropagation();
      setTarget(`${url.pathname}${url.search}${url.hash}`);
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      document.removeEventListener("click", onClick, true);
    };
  }, [dirty]);

  return {
    open: target !== null,
    keepEditing: () => setTarget(null),
    discard: () => {
      const next = target;
      setTarget(null);
      if (next) router.push(next);
    },
  };
}
