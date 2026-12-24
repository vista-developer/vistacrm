"use client";

import { useMemo } from "react";
import {
  QuotationFilterFields,
  readQuotationFilters,
  QUOTATION_MAX_SEARCH,
  quotationListApiParams,
  type QuotationFilterValues,
} from "@/components/quotations/QuotationFilters";
import { useOwnerFilterAccess } from "@/hooks/useOwnerFilterAccess";
import { useSelectedFilterNames } from "@/hooks/useSelectedFilterNames";
import type { ExportListConfig } from "@/lib/export";
import type { SetParams } from "@/lib/list-params";
import { quotationsApi } from "@/store/api/quotationsApi";
import type { ListQuotationsParams } from "@/types";

/** The same fields as the list's filter panel, against the dialog's own copy of the URL. */
function QuotationExportFilterFields({
  values,
  setParams,
}: {
  values: QuotationFilterValues;
  setParams: SetParams;
}) {
  const { showOwnerFilter, myId } = useOwnerFilterAccess(["QUOTATIONS"]);
  const names = useSelectedFilterNames({
    module: "QUOTATIONS",
    owners: values.owners,
    tags: [],
    myId,
    rows: [],
  });
  return (
    <QuotationFilterFields
      values={values}
      names={names}
      showOwnerFilter={showOwnerFilter}
      myId={myId}
      setParams={setParams}
    />
  );
}

/** Reading the filters depends on the reader's reach, as on the list. */
export function useQuotationsExportConfig(): ExportListConfig<
  ListQuotationsParams,
  QuotationFilterValues
> {
  const { showOwnerFilter } = useOwnerFilterAccess(["QUOTATIONS"]);
  return useMemo(
    () => ({
      title: "Export quotations",
      stem: "quotations",
      module: "QUOTATIONS",
      selectable: false,
      searchPlaceholder: "Number, deal or company",
      readFilters: (params) => readQuotationFilters(params, showOwnerFilter),
      toApiParams: quotationListApiParams,
      maxSearch: QUOTATION_MAX_SEARCH,
      FilterFields: QuotationExportFilterFields,
      countEndpoint: quotationsApi.endpoints.exportQuotationsCount,
      downloadEndpoint: quotationsApi.endpoints.exportQuotations,
    }),
    [showOwnerFilter],
  );
}
