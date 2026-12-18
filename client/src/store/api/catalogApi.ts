import { baseApi } from "@/store/api/baseApi";
import type {
  CatalogOptions,
  CatalogVatSplitRequest,
  CreatePackageRequest,
  CreateServiceRequest,
  CurrencyOptions,
  ListCatalogParams,
  Paginated,
  ServiceItem,
  ServicePackageItem,
  UpdatePackageRequest,
  UpdateServiceRequest,
  VatSplitResult,
} from "@/types";

const SERVICE_LIST = { type: "Service", id: "LIST" } as const;
const PACKAGE_LIST = { type: "ServicePackage", id: "LIST" } as const;
const CURRENCY_SETTING = { type: "Setting", id: "CURRENCY" } as const;
const VAT_SETTING = { type: "Setting", id: "VAT" } as const;
/** Deals show the item's current name and archived mark, so every deal read provides this tag. */
const DEAL_CATALOG = { type: "Deal", id: "CATALOG" } as const;

/** What every service change touches: its own row, both lists, the options and the deals. */
function serviceTags(id: string) {
  return [
    { type: "Service" as const, id },
    SERVICE_LIST,
    PACKAGE_LIST,
    DEAL_CATALOG,
    "CatalogOptions" as const,
  ];
}

function packageTags(id: string) {
  return [
    { type: "ServicePackage" as const, id },
    PACKAGE_LIST,
    SERVICE_LIST,
    DEAL_CATALOG,
    "CatalogOptions" as const,
  ];
}

/** Puts the `ids` first, in that order, but only when they are exactly the cached ids. */
function reordered<T extends { id: string }>(draft: T[], ids: string[]): T[] | null {
  const byId = new Map(draft.map((item) => [item.id, item]));
  const ordered = ids.flatMap((id) => {
    const item = byId.get(id);
    return item ? [item] : [];
  });
  return ordered.length === draft.length ? ordered : null;
}

export const catalogApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    /** Always the whole list, in display order (archived: by name). */
    listServices: builder.query<Paginated<ServiceItem>, ListCatalogParams | void>({
      query: (params) => ({
        url: "/catalog/services",
        params: params?.archived ? { archived: true } : undefined,
      }),
      providesTags: (result) => [
        SERVICE_LIST,
        ...(result?.items.map(({ id }) => ({ type: "Service" as const, id })) ??
          []),
      ],
    }),
    createService: builder.mutation<ServiceItem, CreateServiceRequest>({
      query: (body) => ({ url: "/catalog/services", method: "POST", body }),
      invalidatesTags: (result) => [
        ...serviceTags(result?.id ?? "LIST"),
        CURRENCY_SETTING,
      ],
    }),
    updateService: builder.mutation<
      ServiceItem,
      { id: string; body: UpdateServiceRequest }
    >({
      query: ({ id, body }) => ({
        url: `/catalog/services/${id}`,
        method: "PATCH",
        body,
      }),
      invalidatesTags: (_result, _error, { id }) => serviceTags(id),
    }),
    archiveService: builder.mutation<ServiceItem, string>({
      query: (id) => ({
        url: `/catalog/services/${id}/archive`,
        method: "POST",
        body: {},
      }),
      invalidatesTags: (_result, _error, id) => serviceTags(id),
    }),
    unarchiveService: builder.mutation<ServiceItem, string>({
      query: (id) => ({
        url: `/catalog/services/${id}/unarchive`,
        method: "POST",
        body: {},
      }),
      invalidatesTags: (_result, _error, id) => serviceTags(id),
    }),
    deleteService: builder.mutation<{ id: string }, string>({
      query: (id) => ({ url: `/catalog/services/${id}`, method: "DELETE", body: {} }),
      invalidatesTags: (_result, _error, id) => serviceTags(id),
    }),
    orderServices: builder.mutation<Paginated<ServiceItem>, string[]>({
      query: (ids) => ({
        url: "/catalog/services/order",
        method: "PUT",
        body: { ids },
      }),
      // The list shows the new order at once; it goes back if saving fails.
      async onQueryStarted(ids, { dispatch, queryFulfilled }) {
        const patch = dispatch(
          catalogApi.util.updateQueryData("listServices", undefined, (draft) => {
            const ordered = reordered(draft.items, ids);
            if (ordered) draft.items = ordered;
          }),
        );
        try {
          const { data } = await queryFulfilled;
          dispatch(
            catalogApi.util.updateQueryData("listServices", undefined, (draft) => {
              draft.items = data.items;
            }),
          );
        } catch {
          patch.undo();
        }
      },
      // A stale order is a 409: refetch the real list.
      invalidatesTags: (_result, error) =>
        error
          ? [SERVICE_LIST, "CatalogOptions"]
          : ["CatalogOptions"],
    }),

    listPackages: builder.query<
      Paginated<ServicePackageItem>,
      ListCatalogParams | void
    >({
      query: (params) => ({
        url: "/catalog/packages",
        params: params?.archived ? { archived: true } : undefined,
      }),
      providesTags: (result) => [
        PACKAGE_LIST,
        ...(result?.items.map(({ id }) => ({
          type: "ServicePackage" as const,
          id,
        })) ?? []),
      ],
    }),
    createPackage: builder.mutation<ServicePackageItem, CreatePackageRequest>({
      query: (body) => ({ url: "/catalog/packages", method: "POST", body }),
      invalidatesTags: (result) => [
        ...packageTags(result?.id ?? "LIST"),
        CURRENCY_SETTING,
      ],
    }),
    updatePackage: builder.mutation<
      ServicePackageItem,
      { id: string; body: UpdatePackageRequest }
    >({
      query: ({ id, body }) => ({
        url: `/catalog/packages/${id}`,
        method: "PATCH",
        body,
      }),
      invalidatesTags: (_result, _error, { id }) => packageTags(id),
    }),
    archivePackage: builder.mutation<ServicePackageItem, string>({
      query: (id) => ({
        url: `/catalog/packages/${id}/archive`,
        method: "POST",
        body: {},
      }),
      invalidatesTags: (_result, _error, id) => packageTags(id),
    }),
    unarchivePackage: builder.mutation<ServicePackageItem, string>({
      query: (id) => ({
        url: `/catalog/packages/${id}/unarchive`,
        method: "POST",
        body: {},
      }),
      invalidatesTags: (_result, _error, id) => packageTags(id),
    }),
    deletePackage: builder.mutation<{ id: string }, string>({
      query: (id) => ({ url: `/catalog/packages/${id}`, method: "DELETE", body: {} }),
      invalidatesTags: (_result, _error, id) => packageTags(id),
    }),
    orderPackages: builder.mutation<Paginated<ServicePackageItem>, string[]>({
      query: (ids) => ({
        url: "/catalog/packages/order",
        method: "PUT",
        body: { ids },
      }),
      async onQueryStarted(ids, { dispatch, queryFulfilled }) {
        const patch = dispatch(
          catalogApi.util.updateQueryData("listPackages", undefined, (draft) => {
            const ordered = reordered(draft.items, ids);
            if (ordered) draft.items = ordered;
          }),
        );
        try {
          const { data } = await queryFulfilled;
          dispatch(
            catalogApi.util.updateQueryData("listPackages", undefined, (draft) => {
              draft.items = data.items;
            }),
          );
        } catch {
          patch.undo();
        }
      },
      invalidatesTags: (_result, error) =>
        error ? [PACKAGE_LIST, "CatalogOptions"] : ["CatalogOptions"],
    }),

    /** Active currencies for the price forms. Needs `CATALOG.view` only. */
    listCatalogCurrencies: builder.query<CurrencyOptions, void>({
      query: () => "/catalog/currencies",
      providesTags: [CURRENCY_SETTING],
    }),
    /** The deal picker's data (feature 19 reuses it): active services and packages. */
    catalogOptions: builder.query<CatalogOptions, void>({
      query: () => "/catalog/options",
      providesTags: [
        "CatalogOptions",
        SERVICE_LIST,
        PACKAGE_LIST,
        VAT_SETTING,
      ],
    }),
    /** A pure calculation by the server for the price form. No tags; nothing is stored. */
    previewCatalogVat: builder.query<VatSplitResult, CatalogVatSplitRequest>({
      query: (body) => ({ url: "/catalog/vat-split", method: "POST", body }),
      keepUnusedDataFor: 30,
    }),
  }),
});

export const {
  useListServicesQuery,
  useCreateServiceMutation,
  useUpdateServiceMutation,
  useArchiveServiceMutation,
  useUnarchiveServiceMutation,
  useDeleteServiceMutation,
  useOrderServicesMutation,
  useListPackagesQuery,
  useCreatePackageMutation,
  useUpdatePackageMutation,
  useArchivePackageMutation,
  useUnarchivePackageMutation,
  useDeletePackageMutation,
  useOrderPackagesMutation,
  useListCatalogCurrenciesQuery,
  useCatalogOptionsQuery,
  usePreviewCatalogVatQuery,
} = catalogApi;
