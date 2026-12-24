import { baseApi } from "@/store/api/baseApi";
import type {
  Dashboard,
  DashboardFunnel,
  DashboardFunnelPeriod,
  DashboardLeadsByOwner,
  DashboardRange,
  DashboardLeadSourcePeriod,
  DashboardLeadSources,
  DashboardFollowUpsByOwner,
  DashboardRankPeriod,
  DashboardTopClients,
  DashboardTopStaff,
  DashboardMoney,
} from "@/types";

export const dashboardApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getDashboard: builder.query<Dashboard, void>({
      query: () => "/dashboard",
      providesTags: ["Dashboard"],
    }),
    /** The last 12 months of money received and invoiced. Null without Billing and Deals view. */
    getDashboardMoney: builder.query<DashboardMoney | null, void>({
      query: () => "/dashboard/money",
      providesTags: ["Dashboard"],
    }),
    /** The lead funnel for one of three fixed periods. Null without Leads view. */
    getDashboardFunnel: builder.query<
      DashboardFunnel | null,
      DashboardFunnelPeriod
    >({
      query: (period) => ({ url: "/dashboard/leads", params: { period } }),
      providesTags: ["Dashboard"],
    }),
    /** Leads received per staff member and where they are now. Null for Own-scope readers. */
    getDashboardLeadsByOwner: builder.query<
      DashboardLeadsByOwner,
      DashboardRange
    >({
      query: (range) => ({ url: "/dashboard/leads-by-owner", params: range }),
      providesTags: ["Dashboard"],
    }),
    /** Where leads came from, ranked by count. Null without Leads view. */
    getDashboardLeadSources: builder.query<
      DashboardLeadSources,
      DashboardLeadSourcePeriod
    >({
      query: (period) => ({ url: "/dashboard/lead-sources", params: { period } }),
      providesTags: ["Dashboard"],
    }),
    /** Open follow-ups per assignee. Null for Own-scope readers. */
    getDashboardFollowUpsByOwner: builder.query<DashboardFollowUpsByOwner, DashboardRange>({
      query: (range) => ({ url: "/dashboard/follow-ups-by-owner", params: range }),
      providesTags: ["Dashboard"],
    }),
    /** Money received per company, per currency. Null without Billing and Deals view. */
    getDashboardTopClients: builder.query<DashboardTopClients, DashboardRankPeriod>({
      query: (period) => ({ url: "/dashboard/top-clients", params: { period } }),
      providesTags: ["Dashboard"],
    }),
    /** Money received per deal owner, per currency, with the previous period. */
    getDashboardTopStaff: builder.query<DashboardTopStaff, DashboardRankPeriod>({
      query: (period) => ({ url: "/dashboard/top-staff", params: { period } }),
      providesTags: ["Dashboard"],
    }),
  }),
});

export const {
  useGetDashboardQuery,
  useGetDashboardMoneyQuery,
  useGetDashboardFunnelQuery,
  useGetDashboardLeadsByOwnerQuery,
  useGetDashboardLeadSourcesQuery,
  useGetDashboardFollowUpsByOwnerQuery,
  useGetDashboardTopClientsQuery,
  useGetDashboardTopStaffQuery,
} = dashboardApi;
