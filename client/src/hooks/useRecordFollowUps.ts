"use client";

import { skipToken } from "@reduxjs/toolkit/query";
import { useListRecordFollowUpsQuery } from "@/store/api/followUpsApi";
import type { ReassignEntity } from "@/types";

/** How many follow-ups the card shows before "Show more". */
export const RECORD_FOLLOW_UPS_PAGE = 10;

/**
 * A record's follow-ups (the open ones, or the finished ones). The card, the lead's header hint
 * and the lead's menu all read it with the same arguments, so they share one request and never
 * disagree. Always refetched when its component mounts.
 */
export function useRecordFollowUps(
  entity: ReassignEntity,
  recordId: string,
  {
    status = "OPEN",
    limit = RECORD_FOLLOW_UPS_PAGE,
    skip = false,
  }: { status?: "OPEN" | "CLOSED"; limit?: number; skip?: boolean } = {},
) {
  return useListRecordFollowUpsQuery(
    skip ? skipToken : { entity, recordId, status, page: 1, limit },
    { refetchOnMountOrArgChange: true },
  );
}
