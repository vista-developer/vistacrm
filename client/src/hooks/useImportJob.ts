"use client";

import { useEffect, useRef } from "react";
import { usePollWhileVisible } from "@/hooks/usePollWhileVisible";
import {
  IMPORT_POLL_LIMIT_MS,
  IMPORT_POLL_MS,
  entityInfo,
  isActiveImport,
  isFinishedImport,
} from "@/lib/imports";
import { useAppDispatch } from "@/store";
import { baseApi } from "@/store/api/baseApi";
import { useGetImportQuery } from "@/store/api/importsApi";
import type { ImportJobView } from "@/types";

/**
 * The newest known view of a job. `seed` is the answer of the last write (check, start, stop),
 * which can be newer than the stored read for a moment: a finished seed wins, a stored read that
 * has left "Checked" wins over an older "Checked" seed.
 */
function pick(
  read: ImportJobView | undefined,
  seed: ImportJobView | null,
): ImportJobView | null {
  if (seed && isFinishedImport(seed.status)) return seed;
  if (read && read.status !== "PREVIEWED") return read;
  return seed ?? read ?? null;
}

/**
 * Follows one import: reads it, asks again every 2 s while it is waiting or running (and the tab is
 * visible), and when a job that was seen running ends, refreshes the list it added rows to, the
 * dashboard and the tags, once.
 */
export function useImportJob(id: string | null, seed: ImportJobView | null) {
  const dispatch = useAppDispatch();
  const query = useGetImportQuery(id ?? "", { skip: id === null });
  const job = id === null ? null : pick(query.data, seed);
  const active = job !== null && isActiveImport(job.status);

  const polling = usePollWhileVisible({
    active,
    intervalMs: IMPORT_POLL_MS,
    limitMs: IMPORT_POLL_LIMIT_MS,
    onTick: () => void query.refetch(),
  });

  const sawActive = useRef<string | null>(null);
  const jobId = job?.id ?? null;
  const status = job?.status ?? null;
  const entity = job?.entity ?? null;
  useEffect(() => {
    if (jobId === null || status === null || entity === null) return;
    if (isActiveImport(status)) {
      sawActive.current = jobId;
      return;
    }
    if (sawActive.current === jobId && isFinishedImport(status)) {
      sawActive.current = null;
      dispatch(
        baseApi.util.invalidateTags([
          entityInfo(entity).tag,
          "Dashboard",
          "Tag",
        ]),
      );
    }
  }, [jobId, status, entity, dispatch]);

  return {
    job,
    isLoading: query.isLoading && job === null,
    isError: query.isError && job === null,
    isFetching: query.isFetching,
    refetch: query.refetch,
    timedOut: polling.timedOut,
    restart: polling.restart,
  };
}
