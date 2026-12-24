"use client";

import { useMemo } from "react";
import {
  BillingFilterFields,
  BILLING_MAX_SEARCH,
  billingListApiParams,
  readBillingFilters,
  type BillingFilterValues,
} from "@/components/billing/BillingFilters";
import { useOwnerFilterAccess } from "@/hooks/useOwnerFilterAccess";
import { useSelectedFilterNames } from "@/hooks/useSelectedFilterNames";
import type { ExportListConfig } from "@/lib/export";
import type { SetParams } from "@/lib/list-params";
import { billingApi } from "@/store/api/billingApi";
import type { ListBillingCyclesParams } from "@/types";
import {
  PaymentFilterFields,
  paymentListApiParams,
  readPaymentFilters,
  type PaymentFilterValues,
} from "@/components/billing/PaymentFilters";
import {
  TaxInvoiceFilterFields,
  readTaxInvoiceFilters,
  taxInvoiceApiParams,
  type TaxInvoiceFilterValues,
} from "@/components/billing/TaxInvoiceFilters";
import type { ListPaymentsParams, ListTaxInvoicesParams } from "@/types";

/** The same fields as the list's filter panel, against the dialog's own copy of the URL. */
function BillingExportFilterFields({
  values,
  setParams,
}: {
  values: BillingFilterValues;
  setParams: SetParams;
}) {
  const { showOwnerFilter, myId } = useOwnerFilterAccess(["BILLING"]);
  const names = useSelectedFilterNames({
    module: "BILLING",
    owners: values.owners,
    tags: [],
    myId,
    rows: [],
  });
  return (
    <BillingFilterFields
      values={values}
      names={names}
      showOwnerFilter={showOwnerFilter}
      myId={myId}
      setParams={setParams}
    />
  );
}

/** Reading the filters depends on the reader's reach, as on the list. */
export function useBillingExportConfig(): ExportListConfig<
  ListBillingCyclesParams,
  BillingFilterValues
> {
  const { showOwnerFilter } = useOwnerFilterAccess(["BILLING"]);
  return useMemo(
    () => ({
      title: "Export billing periods",
      stem: "billing-periods",
      module: "BILLING",
      selectable: false,
      searchPlaceholder: "Company, deal or invoice number",
      readFilters: (params) => readBillingFilters(params, showOwnerFilter),
      toApiParams: billingListApiParams,
      maxSearch: BILLING_MAX_SEARCH,
      FilterFields: BillingExportFilterFields,
      countEndpoint: billingApi.endpoints.exportBillingCyclesCount,
      downloadEndpoint: billingApi.endpoints.exportBillingCycles,
    }),
    [showOwnerFilter],
  );
}

/** The payments list reaches as far as the narrower of Billing and Deals. */
function PaymentExportFilterFields({
  values,
  setParams,
}: {
  values: PaymentFilterValues;
  setParams: SetParams;
}) {
  const { showOwnerFilter, myId } = useOwnerFilterAccess(["BILLING", "DEALS"]);
  const names = useSelectedFilterNames({
    module: "BILLING",
    owners: values.owners,
    tags: [],
    myId,
    rows: [],
  });
  return (
    <PaymentFilterFields
      values={values}
      names={names}
      showOwnerFilter={showOwnerFilter}
      myId={myId}
      setParams={setParams}
    />
  );
}

export function usePaymentsExportConfig(): ExportListConfig<
  ListPaymentsParams,
  PaymentFilterValues
> {
  const { showOwnerFilter } = useOwnerFilterAccess(["BILLING", "DEALS"]);
  return useMemo(
    () => ({
      title: "Export payments",
      stem: "payments",
      module: "BILLING",
      selectable: false,
      readFilters: (params) => readPaymentFilters(params, showOwnerFilter),
      toApiParams: paymentListApiParams,
      FilterFields: PaymentExportFilterFields,
      countEndpoint: billingApi.endpoints.exportPaymentsCount,
      downloadEndpoint: billingApi.endpoints.exportPayments,
    }),
    [showOwnerFilter],
  );
}

function TaxInvoiceExportFilterFields({
  values,
  setParams,
}: {
  values: TaxInvoiceFilterValues;
  setParams: SetParams;
}) {
  const { showOwnerFilter, myId } = useOwnerFilterAccess(["BILLING", "DEALS"]);
  const names = useSelectedFilterNames({
    module: "BILLING",
    owners: values.owners,
    tags: [],
    myId,
    rows: [],
  });
  return (
    <TaxInvoiceFilterFields
      values={values}
      names={names}
      showOwnerFilter={showOwnerFilter}
      myId={myId}
      setParams={setParams}
    />
  );
}

export function useTaxInvoicesExportConfig(): ExportListConfig<
  ListTaxInvoicesParams,
  TaxInvoiceFilterValues
> {
  const { showOwnerFilter } = useOwnerFilterAccess(["BILLING", "DEALS"]);
  return useMemo(
    () => ({
      title: "Export tax invoices",
      stem: "tax-invoices",
      module: "BILLING",
      selectable: false,
      readFilters: (params) => readTaxInvoiceFilters(params, showOwnerFilter),
      toApiParams: (filters) => taxInvoiceApiParams(filters),
      FilterFields: TaxInvoiceExportFilterFields,
      countEndpoint: billingApi.endpoints.exportTaxInvoicesCount,
      downloadEndpoint: billingApi.endpoints.exportTaxInvoices,
    }),
    [showOwnerFilter],
  );
}
