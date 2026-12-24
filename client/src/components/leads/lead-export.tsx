"use client";

import {
  LeadFilterFields,
  readLeadFilters,
  LEAD_MAX_SEARCH,
  leadListApiParams,
  type LeadFilterValues,
} from "@/components/leads/LeadFilters";
import { useOwnerFilterAccess } from "@/hooks/useOwnerFilterAccess";
import { useSelectedFilterNames } from "@/hooks/useSelectedFilterNames";
import type { ExportListConfig } from "@/lib/export";
import type { SetParams } from "@/lib/list-params";
import { leadsApi } from "@/store/api/leadsApi";
import type { ListLeadsParams } from "@/types";

/** The same fields as the list's filter panel, against the dialog's own copy of the URL. */
function LeadExportFilterFields({
  values,
  setParams,
}: {
  values: LeadFilterValues;
  setParams: SetParams;
}) {
  const { showOwnerFilter, myId } = useOwnerFilterAccess(["LEADS"]);
  const names = useSelectedFilterNames({
    module: "LEADS",
    owners: values.owners,
    tags: values.tags,
    myId,
    rows: [],
  });
  return (
    <LeadFilterFields
      values={values}
      names={names}
      showOwnerFilter={showOwnerFilter}
      myId={myId}
      setParams={setParams}
    />
  );
}

export const LEADS_EXPORT_CONFIG: ExportListConfig<ListLeadsParams, LeadFilterValues> = {
  title: "Export leads",
  stem: "leads",
  module: "LEADS",
  selectable: true,
  searchPlaceholder: "Name, email, phone or company",
  readFilters: readLeadFilters,
  toApiParams: leadListApiParams,
  maxSearch: LEAD_MAX_SEARCH,
  FilterFields: LeadExportFilterFields,
  countEndpoint: leadsApi.endpoints.exportLeadsCount,
  downloadEndpoint: leadsApi.endpoints.exportLeads,
};
