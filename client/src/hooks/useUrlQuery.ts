"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { ParamPatch } from "@/lib/list-params";
import { rememberListUrl } from "@/lib/list-return";

/**
 * Reads and updates list filters in the URL query. Any change except `page` resets the page.
 *
 * `setParams` takes a patch, or a function of the latest pending query that returns one (use it
 * to add or remove one list value without losing quick changes). `latestParams` is the query
 * including changes not yet committed; use it to show filter choices at once.
 *
 * A list page can stay mounted but hidden after you open a record. While the route is not the
 * one this list was opened on, `searchParams` stays at the last value seen there and updates are
 * ignored, so a hidden list never refetches with another route's query or writes to its URL.
 */
export function useUrlQuery() {
  const router = useRouter();
  const livePathname = usePathname();
  const liveParams = useSearchParams();
  const [homePath] = useState(livePathname);
  const active = livePathname === homePath;

  const [kept, setKept] = useState(liveParams);
  if (active && kept.toString() !== liveParams.toString()) setKept(liveParams);
  const searchParams = active ? liveParams : kept;

  // Remember where the list is, so a record page can link back to it exactly as it was left.
  const liveQuery = liveParams.toString();
  useEffect(() => {
    if (active)
      rememberListUrl(
        homePath,
        liveQuery ? `${homePath}?${liveQuery}` : homePath,
      );
  }, [active, homePath, liveQuery]);

  // Queries of navigations started but not yet committed, oldest first, so quick changes all
  // apply (each builds on the one before). When the URL changes, everything up to the query that
  // arrived is done; a query that was never issued (Back/Forward) drops them all, and so does leaving or
  // re-entering the route (a navigation started on it may never commit).
  const [issued, setIssued] = useState<string[]>([]);
  const issuedRef = useRef<string[]>([]);
  const [seenQuery, setSeenQuery] = useState(liveQuery);
  if (seenQuery !== liveQuery) {
    setSeenQuery(liveQuery);
    const at = issued.lastIndexOf(liveQuery);
    setIssued(at >= 0 ? issued.slice(at + 1) : []);
  }
  // Leaving the route (or coming back to it) cancels what was in flight: nothing stays pending.
  const [wasActive, setWasActive] = useState(active);
  if (wasActive !== active) {
    setWasActive(active);
    if (issued.length > 0) setIssued([]);
  }
  // Also re-run when effects restart after the page was hidden, so the ref never keeps a
  // cancelled query.
  useEffect(() => {
    issuedRef.current = active ? issued : [];
  }, [issued, active]);

  const pending = issued.length > 0 ? issued[issued.length - 1] : null;
  const latestParams = useMemo(
    () =>
      active && pending !== null ? new URLSearchParams(pending) : searchParams,
    [active, pending, searchParams],
  );

  const setParams = useCallback(
    (patch: ParamPatch | ((latest: URLSearchParams) => ParamPatch)) => {
      if (livePathname !== homePath) return;
      const queue = issuedRef.current;
      const params = new URLSearchParams(
        queue.length > 0 ? queue[queue.length - 1] : liveParams.toString(),
      );
      const changes =
        typeof patch === "function"
          ? patch(new URLSearchParams(params))
          : patch;
      for (const [key, value] of Object.entries(changes)) {
        if (value === null || value === "") params.delete(key);
        else params.set(key, value);
      }
      if (!("page" in changes)) params.delete("page");
      const query = params.toString();
      // A no-op change leaves nothing pending.
      const next = query === liveParams.toString() ? [] : [...queue, query];
      issuedRef.current = next;
      setIssued(next);
      router.replace(query ? `${homePath}?${query}` : homePath, {
        scroll: false,
      });
    },
    [homePath, livePathname, liveParams, router],
  );

  const clear = useCallback(() => {
    if (livePathname !== homePath) return;
    const next = liveParams.toString() === "" ? [] : [...issuedRef.current, ""];
    issuedRef.current = next;
    setIssued(next);
    router.replace(homePath, { scroll: false });
  }, [homePath, livePathname, liveParams, router]);

  return { searchParams, latestParams, setParams, clear };
}

export function parsePage(value: string | null): number {
  const n = Number(value);
  return Number.isInteger(n) && n >= 1 ? n : 1;
}
