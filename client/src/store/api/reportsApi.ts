import { baseApi } from "@/store/api/baseApi";
import { exportFileResponseHandler } from "@/lib/file-response";
import type {
  ExportCount,
  ExportedFile,
  ReportTableCountArgs,
  ReportTableExportArgs,
  MoneyReport,
  MoneyReportArgs,
  SalesReport,
  SalesReportArgs,
  ServiceWorkReport,
  ServiceWorkReportArgs,
} from "@/types";

/**
 * Reports (feature 26, Part B). Read only; each carries the `Dashboard` tag, so anything that
 * changes a figure (a payment, a tax invoice, a lead, a deal, service work) refreshes them with
 * the dashboard. Id lists are sent comma-separated. The views ask again each time they open.
 */
export const reportsApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    exportReportTableCount: builder.query<ExportCount, ReportTableCountArgs>({
      query: ({ tab, ...params }) => ({
        url: `/reports/${tab}/export/count`,
        params,
      }),
      providesTags: ["Dashboard"],
      keepUnusedDataFor: 0,
    }),
    exportReportTable: builder.mutation<ExportedFile, ReportTableExportArgs>({
      query: ({ tab, ...params }) => ({
        url: `/reports/${tab}/export`,
        method: "GET",
        params,
        responseHandler: exportFileResponseHandler,
        cache: "no-store",
      }),
      invalidatesTags: ["AuditLog"],
    }),
    getSalesReport: builder.query<SalesReport, SalesReportArgs>({
      query: (params) => ({ url: "/reports/sales", params }),
      providesTags: ["Dashboard"],
    }),
    getMoneyReport: builder.query<MoneyReport, MoneyReportArgs>({
      query: (params) => ({ url: "/reports/money", params }),
      providesTags: ["Dashboard"],
    }),
    getServiceWorkReport: builder.query<ServiceWorkReport, ServiceWorkReportArgs>({
      query: (params) => ({ url: "/reports/service-work", params }),
      providesTags: ["Dashboard"],
    }),
  }),
});

export const {
  useGetSalesReportQuery,
  useGetMoneyReportQuery,
  useGetServiceWorkReportQuery,
} = reportsApi;
