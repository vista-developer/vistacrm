import { baseApi } from "@/store/api/baseApi";
import type { AuditLogPage, AuditPerson, ListAuditLogParams } from "@/types";

/**
 * Audit log viewer (feature 27, part D). Read only. Nearly every mutation writes audit rows, so
 * the list refetches on mount instead of being invalidated everywhere; the page has Refresh.
 */
export const auditApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    listAuditLog: builder.query<AuditLogPage, ListAuditLogParams>({
      query: (params) => ({ url: "/audit-log", params }),
      providesTags: [{ type: "AuditLog", id: "LIST" }],
    }),
    /** Every user of the company, for the Person filter. */
    auditLogPeople: builder.query<AuditPerson[], void>({
      query: () => "/audit-log/people",
      providesTags: ["User"],
    }),
  }),
});

export const { useListAuditLogQuery, useAuditLogPeopleQuery } = auditApi;
