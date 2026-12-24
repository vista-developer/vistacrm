"use client";

import { useMemo } from "react";
import {
  ClientFilterFields,
  CLIENT_MAX_SEARCH,
  clientListApiParams,
  readClientFilters,
  type ClientFilterValues,
} from "@/components/clients/ClientFilters";
import { useOwnerFilterAccess } from "@/hooks/useOwnerFilterAccess";
import { usePermission } from "@/hooks/usePermission";
import { useSelectedFilterNames } from "@/hooks/useSelectedFilterNames";
import type { ExportListConfig } from "@/lib/export";
import type { SetParams } from "@/lib/list-params";
import { clientsApi } from "@/store/api/clientsApi";
import type { ListClientsParams } from "@/types";

/** Prices are shown only to readers who may see both billing and deals. */
function useCanViewBilling(): boolean {
  const canBilling = usePermission("BILLING", "view");
  const canDeals = usePermission("DEALS", "view");
  return canBilling && canDeals;
}

/** The same fields as the list's filter panel, against the dialog's own copy of the URL. */
function ClientExportFilterFields({
  values,
  setParams,
}: {
  values: ClientFilterValues;
  setParams: SetParams;
}) {
  const { showOwnerFilter, myId } = useOwnerFilterAccess(["ACCOUNTS"]);
  const canViewBilling = useCanViewBilling();
  const names = useSelectedFilterNames({
    module: "ACCOUNTS",
    owners: values.owners,
    tags: [],
    myId,
    rows: [],
  });
  return (
    <ClientFilterFields
      values={values}
      names={names}
      showOwnerFilter={showOwnerFilter}
      showBillingFilter={canViewBilling}
      myId={myId}
      setParams={setParams}
    />
  );
}

/** The billing filter exists only for readers who see prices, as on the list. */
export function useClientsExportConfig(): ExportListConfig<
  ListClientsParams,
  ClientFilterValues
> {
  const canViewBilling = useCanViewBilling();
  return useMemo(
    () => ({
      title: "Export clients",
      stem: "clients",
      module: "ACCOUNTS",
      selectable: false,
      searchPlaceholder: "Name or TRN",
      readFilters: readClientFilters,
      toApiParams: (filters, search, sort) =>
        clientListApiParams(filters, search, sort, canViewBilling),
      maxSearch: CLIENT_MAX_SEARCH,
      FilterFields: ClientExportFilterFields,
      countEndpoint: clientsApi.endpoints.exportClientsCount,
      downloadEndpoint: clientsApi.endpoints.exportClients,
    }),
    [canViewBilling],
  );
}
