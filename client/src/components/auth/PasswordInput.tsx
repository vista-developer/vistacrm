"use client";

import { useId, useState, type ComponentProps } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { ViewIcon, ViewOffSlashIcon } from "@hugeicons/core-free-icons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

type PasswordInputProps = Omit<ComponentProps<typeof Input>, "type"> & {
  /** Show a "Caps Lock is on" hint while the field is focused. Default true. */
  capsLockHint?: boolean;
  /** Controlled show/hide, so two fields can share one toggle. Omit for the field's own state. */
  visible?: boolean;
  onVisibleChange?: (visible: boolean) => void;
};

export function PasswordInput({
  capsLockHint = true,
  visible: visibleProp,
  onVisibleChange,
  disabled,
  className,
  onKeyDown,
  onKeyUp,
  onBlur,
  "aria-describedby": describedBy,
  ...props
}: PasswordInputProps) {
  const [ownVisible, setOwnVisible] = useState(false);
  const visible = visibleProp ?? ownVisible;
  const setVisible = (next: boolean) => {
    if (visibleProp === undefined) setOwnVisible(next);
    onVisibleChange?.(next);
  };
  const [capsLock, setCapsLock] = useState(false);
  const hintId = useId();

  const describedByIds =
    [describedBy, capsLock ? hintId : undefined].filter(Boolean).join(" ") ||
    undefined;

  return (
    <>
      <div className="relative">
        <Input
          {...props}
          type={visible ? "text" : "password"}
          disabled={disabled}
          className={cn("pe-11", className)}
          aria-describedby={describedByIds}
          onKeyDown={(event) => {
            if (capsLockHint) setCapsLock(event.getModifierState("CapsLock"));
            onKeyDown?.(event);
          }}
          onKeyUp={(event) => {
            if (capsLockHint) setCapsLock(event.getModifierState("CapsLock"));
            onKeyUp?.(event);
          }}
          onBlur={(event) => {
            setCapsLock(false);
            onBlur?.(event);
          }}
        />
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className="absolute end-0.5 top-1/2 -translate-y-1/2"
          aria-label="Show password"
          aria-pressed={visible}
          disabled={disabled}
          onClick={() => setVisible(!visible)}
        >
          <HugeiconsIcon
            icon={visible ? ViewOffSlashIcon : ViewIcon}
            strokeWidth={2}
            aria-hidden="true"
          />
        </Button>
      </div>
      {capsLock ? (
        <p id={hintId} role="status" className="text-xs text-muted-foreground">
          Caps Lock is on.
        </p>
      ) : null}
    </>
  );
}
