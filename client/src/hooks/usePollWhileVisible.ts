import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Calls `onTick` every `intervalMs` while `active`, for at most `limitMs` of visible time. It
 * pauses while the tab is hidden and asks once when the tab is shown again. A page that Next keeps
 * mounted but hidden has its effects cleaned up, so it stops too and starts again on return.
 * `timedOut` turns true when the limit is reached; `restart` begins a new window.
 */
export function usePollWhileVisible({
  active,
  intervalMs,
  limitMs,
  onTick,
}: {
  active: boolean;
  intervalMs: number;
  limitMs: number;
  onTick: () => void;
}) {
  const [round, setRound] = useState(0);
  const [timedOut, setTimedOut] = useState(false);
  const tick = useRef(onTick);
  useEffect(() => {
    tick.current = onTick;
  });

  useEffect(() => {
    if (!active) return;
    let elapsed = 0;
    let timer: number | undefined;
    const stop = () => {
      if (timer !== undefined) window.clearInterval(timer);
      timer = undefined;
    };
    const start = () => {
      if (timer !== undefined) return;
      timer = window.setInterval(() => {
        elapsed += intervalMs;
        if (elapsed > limitMs) {
          stop();
          setTimedOut(true);
          return;
        }
        tick.current();
      }, intervalMs);
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        stop();
      } else if (elapsed <= limitMs) {
        tick.current();
        start();
      }
    };
    if (document.visibilityState !== "hidden") start();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [active, intervalMs, limitMs, round]);

  const restart = useCallback(() => {
    setTimedOut(false);
    setRound((value) => value + 1);
  }, []);

  return { timedOut: active && timedOut, restart };
}
