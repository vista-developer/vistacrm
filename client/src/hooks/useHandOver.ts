"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useHandOverRecordsMutation } from "@/store/api/ownershipApi";
import { isApiError } from "@/lib/api-error";
import type { HandOverEntity } from "@/types";

export type HandOverStep = { entity: HandOverEntity; count: number };

export type HandOverPlan = {
  fromUserId: string;
  newOwnerId: string;
  /** Entities to move, in order, with how many the summary counted (for the progress line). */
  steps: HandOverStep[];
};

export type HandOverPhase =
  /** Not started, or refused before anything moved (see `fieldError`). */
  | "idle"
  | "running"
  /** Stopped by the user or because the page was hidden. */
  | "stopped"
  /** Stopped by an error or by a batch that moved nothing. */
  | "failed"
  | "done";

export type HandOverProgress = {
  phase: HandOverPhase;
  moved: number;
  total: number;
  message: string | null;
  /** A 400 on `newOwnerId` before anything moved. */
  fieldError: string | null;
};

const INITIAL: HandOverProgress = {
  phase: "idle",
  moved: 0,
  total: 0,
  message: null,
  fieldError: null,
};

const GENERIC_ERROR = "Something went wrong. Try again.";
const NO_PROGRESS =
  "Nothing could be moved. Someone may have changed these records. Reload and try again.";

/**
 * Moves everything a person owns, entity by entity and batch by batch, until the server says
 * nothing remains. Each call moves at most one batch, so stopping loses nothing: what moved
 * stays moved, and `resume` continues with what is left.
 *
 * Never runs twice at once. It stops on an error, on a batch that moves nothing while records
 * remain, on `stop`, and when the component that uses it is hidden or unmounted (effect
 * cleanup). It never restarts by itself; `resume` is always a click.
 */
export function useHandOver() {
  const [handOver] = useHandOverRecordsMutation();
  const [progress, setProgress] = useState<HandOverProgress>(INITIAL);
  const runningRef = useRef(false);
  // Bumped to cancel the loop that is running: it checks after every await.
  const runIdRef = useRef(0);
  const planRef = useRef<HandOverPlan | null>(null);
  const stepRef = useRef(0);
  const movedRef = useRef(0);

  const cancelRun = useCallback(() => {
    runIdRef.current += 1;
    runningRef.current = false;
  }, []);

  // Hidden or unmounted: stop. Effects restart when a hidden page is shown again; the loop does not.
  useEffect(
    () => () => {
      if (runningRef.current) {
        cancelRun();
        setProgress((p) =>
          p.phase === "running"
            ? {
                ...p,
                phase: "stopped",
                message: "Stopped. Continue to move the rest.",
              }
            : p,
        );
      }
    },
    [cancelRun],
  );

  const run = useCallback(async () => {
    const plan = planRef.current;
    if (!plan || runningRef.current) return;
    runningRef.current = true;
    const runId = ++runIdRef.current;
    const current = () => runIdRef.current === runId;
    setProgress((p) => ({
      ...p,
      phase: "running",
      message: null,
      fieldError: null,
    }));

    try {
      while (stepRef.current < plan.steps.length) {
        const { entity } = plan.steps[stepRef.current];
        // Batches of one entity, until it has nothing left.
        for (;;) {
          const result = await handOver({
            entity,
            fromUserId: plan.fromUserId,
            newOwnerId: plan.newOwnerId,
          }).unwrap();
          // Count the batch even if the run was stopped meanwhile: the server did move it.
          movedRef.current += result.moved;
          const moved = movedRef.current;
          setProgress((p) => ({ ...p, moved }));
          if (!current()) return;
          if (result.remaining === 0) break;
          if (result.moved === 0) {
            setProgress((p) => ({ ...p, phase: "failed", message: NO_PROGRESS }));
            runningRef.current = false;
            return;
          }
        }
        stepRef.current += 1;
      }
      setProgress((p) => ({ ...p, phase: "done", message: null }));
      runningRef.current = false;
    } catch (err) {
      if (!current()) return;
      runningRef.current = false;
      const message = isApiError(err) ? err.message : GENERIC_ERROR;
      const fieldError =
        isApiError(err) && err.status === 400
          ? (err.fieldErrors?.newOwnerId?.join(". ") ?? null)
          : null;
      setProgress((p) =>
        fieldError && movedRef.current === 0
          ? { ...p, phase: "idle", message: null, fieldError }
          : { ...p, phase: "failed", message },
      );
    }
  }, [handOver]);

  const start = useCallback(
    (plan: HandOverPlan) => {
      if (runningRef.current) return;
      planRef.current = plan;
      stepRef.current = 0;
      movedRef.current = 0;
      setProgress({
        ...INITIAL,
        total: plan.steps.reduce((sum, s) => sum + s.count, 0),
      });
      void run();
    },
    [run],
  );

  const resume = useCallback(() => {
    void run();
  }, [run]);

  const stop = useCallback(() => {
    if (!runningRef.current) return;
    cancelRun();
    setProgress((p) => ({
      ...p,
      phase: "stopped",
      message: "Stopped. Continue to move the rest.",
    }));
  }, [cancelRun]);

  return { progress, start, resume, stop };
}
