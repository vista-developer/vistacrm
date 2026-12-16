import { baseApi } from "@/store/api/baseApi";
import type { LeadNote, ListLeadNotesParams, Paginated } from "@/types";

const notesTag = (leadId: string) =>
  ({ type: "Activity", id: `LEAD:${leadId}` }) as const;
/** Notes are written to History only when edited or deleted, but an open History may show it. */
const historyTag = (leadId: string) =>
  ({ type: "Lead", id: `HISTORY:${leadId}` }) as const;

export const leadNotesApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    listLeadNotes: builder.query<Paginated<LeadNote>, ListLeadNotesParams>({
      query: ({ leadId, ...params }) => ({
        url: `/leads/${leadId}/notes`,
        params,
      }),
      providesTags: (_result, _error, { leadId }) => [notesTag(leadId)],
    }),
    addLeadNote: builder.mutation<LeadNote, { leadId: string; body: string }>({
      query: ({ leadId, body }) => ({
        url: `/leads/${leadId}/notes`,
        method: "POST",
        body: { body },
      }),
      invalidatesTags: (_result, _error, { leadId }) => [
        notesTag(leadId),
        historyTag(leadId),
      ],
    }),
    updateLeadNote: builder.mutation<
      LeadNote,
      { leadId: string; noteId: string; body: string }
    >({
      query: ({ leadId, noteId, body }) => ({
        url: `/leads/${leadId}/notes/${noteId}`,
        method: "PATCH",
        body: { body },
      }),
      invalidatesTags: (_result, _error, { leadId }) => [
        notesTag(leadId),
        historyTag(leadId),
      ],
    }),
    deleteLeadNote: builder.mutation<
      { id: string },
      { leadId: string; noteId: string }
    >({
      query: ({ leadId, noteId }) => ({
        url: `/leads/${leadId}/notes/${noteId}`,
        method: "DELETE",
      }),
      invalidatesTags: (_result, _error, { leadId }) => [
        notesTag(leadId),
        historyTag(leadId),
      ],
    }),
  }),
});

export const {
  useListLeadNotesQuery,
  useAddLeadNoteMutation,
  useUpdateLeadNoteMutation,
  useDeleteLeadNoteMutation,
} = leadNotesApi;
