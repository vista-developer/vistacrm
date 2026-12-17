"use client";

import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { HugeiconsIcon } from "@hugeicons/react";
import { Cancel01Icon } from "@hugeicons/core-free-icons";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { DialogOverlay, DialogPortal } from "@/components/ui/dialog";

/**
 * `DialogContent` for long forms: the card is as tall as its content and the whole page behind it
 * scrolls (Base UI's "outside scroll" dialog), instead of a scroll bar inside the card. Same
 * look, animation, close button and props as `DialogContent`; compose it with the same
 * `Dialog`, `DialogHeader`, `DialogFooter` and so on.
 *
 * The card is centred when it fits and starts at the top, with even padding, when it does not.
 * Pressing outside the card closes it; the page's own scroll bar does not.
 */
export function ScrollDialogContent({
  className,
  children,
  showCloseButton = true,
  ...props
}: DialogPrimitive.Popup.Props & { showCloseButton?: boolean }) {
  return (
    <DialogPortal>
      <DialogOverlay />
      <DialogPrimitive.Viewport
        data-slot="dialog-viewport"
        className="fixed inset-0 z-50 overflow-y-auto overscroll-contain"
      >
        <div className="flex min-h-full items-center justify-center p-4 sm:p-6">
          <DialogPrimitive.Popup
            data-slot="dialog-content"
            className={cn(
              "relative grid w-full gap-6 rounded-4xl bg-popover p-6 text-sm text-popover-foreground ring-1 ring-foreground/5 duration-100 outline-none sm:max-w-md data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95",
              className,
            )}
            {...props}
          >
            {children}
            {showCloseButton && (
              <DialogPrimitive.Close
                data-slot="dialog-close"
                render={
                  <Button
                    variant="ghost"
                    className="absolute top-4 end-4"
                    size="icon-sm"
                  />
                }
              >
                <HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} />
                <span className="sr-only">Close</span>
              </DialogPrimitive.Close>
            )}
          </DialogPrimitive.Popup>
        </div>
      </DialogPrimitive.Viewport>
    </DialogPortal>
  );
}
