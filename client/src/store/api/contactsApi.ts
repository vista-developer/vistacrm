import { baseApi } from "@/store/api/baseApi";
import { exportCountQuery, exportFileQuery } from "@/store/api/exportEndpoints";
import type { ExportCount, ExportCountParams, ExportParams, ExportedFile } from "@/types";
import type {
  CheckContactDuplicatesParams,
  ContactDetail,
  ContactDuplicates,
  ContactSummary,
  CreateContactRequest,
  ListContactsParams,
  Paginated,
  UpdateContactRequest,
} from "@/types";

const CONTACT_LIST = { type: "Contact", id: "LIST" } as const;
const CONTACT_DUPLICATES = { type: "Contact", id: "DUPLICATES" } as const;
/** Replacing a primary changes other contacts, so any contact write refreshes cached details. */
const CONTACT_RELATIONS = { type: "Contact", id: "RELATIONS" } as const;
const LEAD_DUPLICATES = { type: "Lead", id: "DUPLICATES" } as const;
/** Deal cards show the contact name and its archived label. */
const DEALS = { type: "Deal" } as const;
const TAG_OPTIONS = { type: "Tag", id: "OPTIONS" } as const;

export const contactsApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    exportContactsCount: builder.query<ExportCount, ExportCountParams<ListContactsParams>>({
      query: exportCountQuery<ListContactsParams>("/contacts/export/count"),
      providesTags: [{ type: "Contact", id: "LIST" }],
      keepUnusedDataFor: 0,
    }),
    exportContacts: builder.mutation<ExportedFile, ExportParams<ListContactsParams>>({
      query: exportFileQuery<ListContactsParams>("/contacts/export"),
      invalidatesTags: ["AuditLog"],
    }),
    listContacts: builder.query<
      Paginated<ContactSummary>,
      ListContactsParams | void
    >({
      query: (params) => ({ url: "/contacts", params: params ?? undefined }),
      providesTags: (result) => [
        CONTACT_LIST,
        ...(result?.items.map(({ id }) => ({ type: "Contact" as const, id })) ??
          []),
      ],
    }),
    getContact: builder.query<ContactDetail, string>({
      query: (id) => `/contacts/${id}`,
      providesTags: (_result, _error, id) => [
        { type: "Contact", id },
        CONTACT_RELATIONS,
      ],
    }),
    checkContactDuplicates: builder.query<
      ContactDuplicates,
      CheckContactDuplicatesParams
    >({
      query: (params) => ({ url: "/contacts/duplicates", params }),
      providesTags: [CONTACT_DUPLICATES],
    }),
    createContact: builder.mutation<ContactDetail, CreateContactRequest>({
      query: (body) => ({ url: "/contacts", method: "POST", body }),
      invalidatesTags: [
        CONTACT_LIST,
        CONTACT_DUPLICATES,
        LEAD_DUPLICATES,
        CONTACT_RELATIONS,
        TAG_OPTIONS,
      ],
    }),
    updateContact: builder.mutation<
      ContactDetail,
      { id: string } & UpdateContactRequest
    >({
      query: ({ id, ...body }) => ({
        url: `/contacts/${id}`,
        method: "PATCH",
        body,
      }),
      invalidatesTags: (_result, _error, { id }) => [
        { type: "Contact", id },
        CONTACT_LIST,
        CONTACT_DUPLICATES,
        LEAD_DUPLICATES,
        CONTACT_RELATIONS,
        TAG_OPTIONS,
        DEALS,
        "Attachment",
      ],
    }),
    archiveContact: builder.mutation<ContactDetail, string>({
      query: (id) => ({
        url: `/contacts/${id}/archive`,
        method: "POST",
        body: {},
      }),
      invalidatesTags: (_result, _error, id) => [
        { type: "Contact", id },
        CONTACT_LIST,
        CONTACT_DUPLICATES,
        LEAD_DUPLICATES,
        CONTACT_RELATIONS,
        DEALS,
        "FollowUp",
        "Attachment",
      ],
    }),
    unarchiveContact: builder.mutation<ContactDetail, string>({
      query: (id) => ({
        url: `/contacts/${id}/unarchive`,
        method: "POST",
        body: {},
      }),
      invalidatesTags: (_result, _error, id) => [
        { type: "Contact", id },
        CONTACT_LIST,
        CONTACT_DUPLICATES,
        LEAD_DUPLICATES,
        CONTACT_RELATIONS,
        DEALS,
        "FollowUp",
        "Attachment",
      ],
    }),
  }),
});

export const {
  useListContactsQuery,
  useGetContactQuery,
  useCheckContactDuplicatesQuery,
  useCreateContactMutation,
  useUpdateContactMutation,
  useArchiveContactMutation,
  useUnarchiveContactMutation,
} = contactsApi;
