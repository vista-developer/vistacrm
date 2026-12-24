"use client";

import { useMemo } from "react";
import {
  ServiceFilterFields,
  readServiceFilters,
  SERVICE_MAX_SEARCH,
  serviceListApiParams,
  type ServiceFilterValues,
} from "@/components/services/ServiceFilters";
import { useOwnerFilterAccess } from "@/hooks/useOwnerFilterAccess";
import { usePermission } from "@/hooks/usePermission";
import { useSelectedFilterNames } from "@/hooks/useSelectedFilterNames";
import type { ExportListConfig } from "@/lib/export";
import type { SetParams } from "@/lib/list-params";
import { clientServicesApi } from "@/store/api/clientServicesApi";
import type { ListServiceCyclesParams } from "@/types";

/** The same fields as the list's filter panel (list view), against the dialog's own copy of the URL. */
function ServiceExportFilterFields({
  values,
  setParams,
}: {
  values: ServiceFilterValues;
  setParams: SetParams;
}) {
  const { showOwnerFilter, myId } = useOwnerFilterAccess(["CLIENT_SERVICES"]);
  const canFilterServices = usePermission("CATALOG", "view");
  const canFilterClients = usePermission("ACCOUNTS", "view");
  const names = useSelectedFilterNames({
    module: "CLIENT_SERVICES",
    owners: values.owners,
    tags: [],
    companies: values.clients,
    canLookupCompanies: canFilterClients,
    myId,
    rows: [],
  });
  return (
    <ServiceFilterFields
      values={values}
      names={names}
      board={false}
      showOwnerFilter={showOwnerFilter}
      canFilterServices={canFilterServices}
      canFilterClients={canFilterClients}
      myId={myId}
      setParams={setParams}
    />
  );
}

/** Reading the filters depends on the reader's reach and rights, as on the list. */
export function useServiceWorkExportConfig(): ExportListConfig<
  ListServiceCyclesParams,
  ServiceFilterValues
> {
  const { showOwnerFilter } = useOwnerFilterAccess(["CLIENT_SERVICES"]);
  const canFilterServices = usePermission("CATALOG", "view");
  const canFilterClients = usePermission("ACCOUNTS", "view");
  return useMemo(
    () => ({
      title: "Export service work",
      stem: "service-work",
      module: "CLIENT_SERVICES",
      selectable: false,
      searchPlaceholder: "Client, service or reference",
      readFilters: (params) =>
        readServiceFilters(params, {
          owners: showOwnerFilter,
          services: canFilterServices,
          clients: canFilterClients,
        }),
      toApiParams: serviceListApiParams,
      maxSearch: SERVICE_MAX_SEARCH,
      FilterFields: ServiceExportFilterFields,
      countEndpoint: clientServicesApi.endpoints.exportServiceWorkCount,
      downloadEndpoint: clientServicesApi.endpoints.exportServiceWork,
    }),
    [showOwnerFilter, canFilterServices, canFilterClients],
  );
}
