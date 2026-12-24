"use client";

import { useMemo } from "react";
import {
  ContactFilterFields,
  NO_COMPANY,
  readContactFilters,
  CONTACT_MAX_SEARCH,
  contactListApiParams,
  type ContactFilterValues,
} from "@/components/contacts/ContactFilters";
import { useOwnerFilterAccess } from "@/hooks/useOwnerFilterAccess";
import { usePermission } from "@/hooks/usePermission";
import { useSelectedFilterNames } from "@/hooks/useSelectedFilterNames";
import type { ExportListConfig } from "@/lib/export";
import type { SetParams } from "@/lib/list-params";
import { contactsApi } from "@/store/api/contactsApi";
import type { ListContactsParams } from "@/types";

/** The same fields as the list's filter panel, against the dialog's own copy of the URL. */
function ContactExportFilterFields({
  values,
  setParams,
}: {
  values: ContactFilterValues;
  setParams: SetParams;
}) {
  const { showOwnerFilter, myId } = useOwnerFilterAccess(["CONTACTS"]);
  const canFilterByCompany = usePermission("ACCOUNTS", "view");
  const names = useSelectedFilterNames({
    module: "CONTACTS",
    owners: values.owners,
    tags: values.tags,
    companies: values.companies.filter((c) => c !== NO_COMPANY),
    canLookupCompanies: canFilterByCompany,
    myId,
    rows: [],
  });
  return (
    <ContactFilterFields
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
export function useContactsExportConfig(): ExportListConfig<
  ListContactsParams,
  ContactFilterValues
> {
  const canViewAccounts = usePermission("ACCOUNTS", "view");
  return useMemo(
    () => ({
      title: "Export contacts",
      stem: "contacts",
      module: "CONTACTS",
      selectable: true,
      searchPlaceholder: "Name, email, phone or company",
      readFilters: (params) => readContactFilters(params, canViewAccounts),
      toApiParams: contactListApiParams,
      maxSearch: CONTACT_MAX_SEARCH,
      FilterFields: ContactExportFilterFields,
      countEndpoint: contactsApi.endpoints.exportContactsCount,
      downloadEndpoint: contactsApi.endpoints.exportContacts,
    }),
    [canViewAccounts],
  );
}
