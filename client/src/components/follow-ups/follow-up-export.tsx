"use client";

import {
  FollowUpFilterFields,
  FOLLOW_UP_MAX_SEARCH,
  followUpListApiParams,
  readFollowUpFilters,
  type FollowUpFilterValues,
} from "@/components/follow-ups/FollowUpFilters";
import { useOwnerFilterAccess } from "@/hooks/useOwnerFilterAccess";
import { useSelectedFilterNames } from "@/hooks/useSelectedFilterNames";
import type { ExportListConfig } from "@/lib/export";
import type { SetParams } from "@/lib/list-params";
import { followUpsApi } from "@/store/api/followUpsApi";
import type { ListFollowUpsParams } from "@/types";

/** The same fields as the list's filter panel, against the dialog's own copy of the URL. */
function FollowUpExportFilterFields({
  values,
  setParams,
}: {
  values: FollowUpFilterValues;
  setParams: SetParams;
}) {
  const { showOwnerFilter, myId } = useOwnerFilterAccess(["TASKS"]);
  const names = useSelectedFilterNames({
    module: "TASKS",
    owners: values.assignees,
    tags: [],
    myId,
    rows: [],
  });
  return (
    <FollowUpFilterFields
      values={values}
      names={names}
      showAssigneeFilter={showOwnerFilter}
      myId={myId}
      setParams={setParams}
    />
  );
}

export const FOLLOW_UPS_EXPORT_CONFIG: ExportListConfig<
  ListFollowUpsParams,
  FollowUpFilterValues
> = {
  title: "Export follow-ups",
  stem: "follow-ups",
  module: "TASKS",
  selectable: false,
  searchPlaceholder: "Follow-ups and records",
  readFilters: readFollowUpFilters,
  toApiParams: followUpListApiParams,
  maxSearch: FOLLOW_UP_MAX_SEARCH,
  FilterFields: FollowUpExportFilterFields,
  countEndpoint: followUpsApi.endpoints.exportFollowUpsCount,
  downloadEndpoint: followUpsApi.endpoints.exportFollowUps,
};

