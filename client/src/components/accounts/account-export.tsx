"use client";

import {
  AccountFilterFields,
  readAccountFilters,
  ACCOUNT_MAX_SEARCH,
  accountListApiParams,
  type AccountFilterValues,
} from "@/components/accounts/AccountFilters";
import { useOwnerFilterAccess } from "@/hooks/useOwnerFilterAccess";
import { useSelectedFilterNames } from "@/hooks/useSelectedFilterNames";
import type { ExportListConfig } from "@/lib/export";
import type { SetParams } from "@/lib/list-params";
import { accountsApi } from "@/store/api/accountsApi";
import type { ListAccountsParams } from "@/types";

/** The same fields as the list's filter panel, against the dialog's own copy of the URL. */
function AccountExportFilterFields({
  values,
  setParams,
}: {
  values: AccountFilterValues;
  setParams: SetParams;
}) {
  const { showOwnerFilter, myId } = useOwnerFilterAccess(["ACCOUNTS"]);
  const names = useSelectedFilterNames({
    module: "ACCOUNTS",
    owners: values.owners,
    tags: values.tags,
    myId,
    rows: [],
  });
  return (
    <AccountFilterFields
      values={values}
      names={names}
      showOwnerFilter={showOwnerFilter}
      myId={myId}
      setParams={setParams}
    />
  );
}

export const ACCOUNTS_EXPORT_CONFIG: ExportListConfig<
  ListAccountsParams,
  AccountFilterValues
> = {
  title: "Export companies",
  stem: "companies",
  module: "ACCOUNTS",
  selectable: true,
  searchPlaceholder: "Name, domain or TRN",
  readFilters: readAccountFilters,
  toApiParams: accountListApiParams,
  maxSearch: ACCOUNT_MAX_SEARCH,
  FilterFields: AccountExportFilterFields,
  countEndpoint: accountsApi.endpoints.exportAccountsCount,
  downloadEndpoint: accountsApi.endpoints.exportAccounts,
};
