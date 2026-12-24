"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { Search01Icon } from "@hugeicons/core-free-icons";
import { GlobalSearchDialog } from "@/components/search/GlobalSearchDialog";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";

/** Mac keyboards show the Command key; everything else shows Ctrl. Known only after mount. */
const noSubscribe = () => () => {};

function useShortcutLabel(): string {
  return useSyncExternalStore(
    noSubscribe,
    () => (/Mac|iPhone|iPad/i.test(navigator.userAgent) ? "⌘ K" : "Ctrl K"),
    () => "Ctrl K",
  );
}

/**
 * The header search: a field-like button from `md` up, an icon button on phones. Ctrl or Cmd + K
 * opens it from anywhere, unless another dialog is open.
 */
export function GlobalSearchButton() {
  const [open, setOpen] = useState(false);
  const shortcut = useShortcutLabel();

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key.toLowerCase() !== "k") return;
      if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
      if (!open && document.querySelector('[role="dialog"], [role="alertdialog"]')) {
        // Another dialog or sheet is open: leave it alone.
        return;
      }
      event.preventDefault();
      setOpen(!open);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  return (
    <>
      <Button
        type="button"
        variant="outline"
        className="hidden h-10 w-56 justify-start gap-2 text-muted-foreground md:inline-flex lg:w-72"
        onClick={() => setOpen(true)}
        aria-label="Search"
        aria-keyshortcuts="Control+K Meta+K"
      >
        <HugeiconsIcon icon={Search01Icon} strokeWidth={2} aria-hidden />
        <span className="flex-1 text-start">Search</span>
        <Kbd>{shortcut}</Kbd>
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="size-11 md:hidden"
        onClick={() => setOpen(true)}
        aria-label="Search"
      >
        <HugeiconsIcon icon={Search01Icon} strokeWidth={2} aria-hidden />
      </Button>
      <GlobalSearchDialog open={open} onOpenChange={setOpen} />
    </>
  );
}
