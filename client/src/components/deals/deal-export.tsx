"use client";

import { useMemo } from "react";
import {
  DealFilterFields,
  readDealFilters,
  DEAL_MAX_SEARCH,
  dealListApiParams,
  type DealFilterValues,
} from "@/components/deals/DealFilters";
import { useOwnerFilterAccess } from "@/hooks/useOwnerFilterAccess";
import { usePermission } from "@/hooks/usePermission";
import { useSelectedFilterNames } from "@/hooks/useSelectedFilterNames";
import type { ExportListConfig } from "@/lib/export";
import type { SetParams } from "@/lib/list-params";
import { dealsApi } from "@/store/api/dealsApi";
import type { ListDealsParams } from "@/types";

/** The same fields as the list's filter panel, against the dialog's own copy of the URL. */
function DealExportFilterFields({
  values,
  setParams,
}: {
  values: DealFilterValues;
  setParams: SetParams;
}) {
  const { showOwnerFilter, myId } = useOwnerFilterAccess(["DEALS"]);
  const canFilterByCompany = usePermission("ACCOUNTS", "view");
  const names = useSelectedFilterNames({
    module: "DEALS",
    owners: values.owners,
    tags: values.tags,
    companies: values.companies,
    canLookupCompanies: canFilterByCompany,
    myId,
    rows: [],
  });
  return (
    <DealFilterFields
      values={values}
      names={names}
      canFilterByCompany={canFilterByCompany}
      showOwnerFilter={showOwnerFilter}
      myId={myId}
      setParams={setParams}
    />
  );
}

/** Reading the filters depends on ACCOUNTS.view, as on the list. */
export function useDealsExportConfig(): ExportListConfig<
  ListDealsParams,
  DealFilterValues
> {
  const canFilterByCompany = usePermission("ACCOUNTS", "view");
  return useMemo(
    () => ({
      title: "Export deals",
      stem: "deals",
      module: "DEALS",
      selectable: true,
      searchPlaceholder: "Title or company",
      readFilters: (params) => readDealFilters(params, canFilterByCompany),
      toApiParams: dealListApiParams,
      maxSearch: DEAL_MAX_SEARCH,
      FilterFields: DealExportFilterFields,
      countEndpoint: dealsApi.endpoints.exportDealsCount,
      downloadEndpoint: dealsApi.endpoints.exportDeals,
    }),
    [canFilterByCompany],
  );
}
