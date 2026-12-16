"use client";

import { useCallback, useState } from "react";

/**
 * State for a dialog or sheet that stays mounted so its enter and exit animations run.
 * `value` is kept after `hide()` until `clear()` (call it from `onOpenChangeComplete(false)`),
 * so the content does not blank or change during the exit. `session` changes on every `show()`,
 * so a form keyed by it starts fresh for each opening. `openedAt` (ms) is when it was last shown.
 */
export function useExitableDialog<T>() {
  const [state, setState] = useState<{
    value: T | null;
    open: boolean;
    session: number;
    openedAt: number;
  }>({
    value: null,
    open: false,
    session: 0,
    openedAt: 0,
  });

  const show = useCallback(
    (value: T) =>
      setState((s) => ({
        value,
        open: true,
        session: s.session + 1,
        openedAt: Date.now(),
      })),
    [],
  );
  const hide = useCallback(() => setState((s) => ({ ...s, open: false })), []);
  const clear = useCallback(
    () => setState((s) => (s.open ? s : { ...s, value: null })),
    [],
  );

  return { ...state, show, hide, clear };
}
