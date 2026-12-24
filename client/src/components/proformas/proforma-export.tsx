"use client";

import { useMemo } from "react";
import {
  ProformaFilterFields,
  readProformaFilters,
  PROFORMA_MAX_SEARCH,
  proformaListApiParams,
  type ProformaFilterValues,
} from "@/components/proformas/ProformaFilters";
import { useOwnerFilterAccess } from "@/hooks/useOwnerFilterAccess";
import { useSelectedFilterNames } from "@/hooks/useSelectedFilterNames";
import type { ExportListConfig } from "@/lib/export";
import type { SetParams } from "@/lib/list-params";
import { proformasApi } from "@/store/api/proformasApi";
import type { ListProformasParams } from "@/types";

/** The same fields as the list's filter panel, against the dialog's own copy of the URL. */
function ProformaExportFilterFields({
  values,
  setParams,
}: {
  values: ProformaFilterValues;
  setParams: SetParams;
}) {
  const { showOwnerFilter, myId } = useOwnerFilterAccess(["PROFORMAS"]);
  const names = useSelectedFilterNames({
    module: "PROFORMAS",
    owners: values.owners,
    tags: [],
    myId,
    rows: [],
  });
  return (
    <ProformaFilterFields
      values={values}
      names={names}
      showOwnerFilter={showOwnerFilter}
      myId={myId}
      setParams={setParams}
    />
  );
}

/** Reading the filters depends on the reader's reach, as on the list. */
export function useProformasExportConfig(): ExportListConfig<
  ListProformasParams,
  ProformaFilterValues
> {
  const { showOwnerFilter } = useOwnerFilterAccess(["PROFORMAS"]);
  return useMemo(
    () => ({
      title: "Export proformas",
      stem: "proformas",
      module: "PROFORMAS",
      selectable: false,
      searchPlaceholder: "Number, deal or company",
      readFilters: (params) => readProformaFilters(params, showOwnerFilter),
      toApiParams: proformaListApiParams,
      maxSearch: PROFORMA_MAX_SEARCH,
      FilterFields: ProformaExportFilterFields,
      countEndpoint: proformasApi.endpoints.exportProformasCount,
      downloadEndpoint: proformasApi.endpoints.exportProformas,
    }),
    [showOwnerFilter],
  );
}
