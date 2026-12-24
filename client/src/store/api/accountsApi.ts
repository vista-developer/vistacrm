import { baseApi } from "@/store/api/baseApi";
import { exportCountQuery, exportFileQuery } from "@/store/api/exportEndpoints";
import type { ExportCount, ExportCountParams, ExportParams, ExportedFile } from "@/types";
import type {
  AccountDetail,
  AccountDuplicates,
  AccountOption,
  AccountSummary,
  CheckAccountDuplicatesParams,
  CreateAccountRequest,
  ListAccountOptionsParams,
  ListAccountsParams,
  Paginated,
  UpdateAccountRequest,
} from "@/types";

const ACCOUNT_LIST = { type: "Account", id: "LIST" } as const;
const ACCOUNT_OPTIONS = { type: "Account", id: "OPTIONS" } as const;
const ACCOUNT_DUPLICATES = { type: "Account", id: "DUPLICATES" } as const;
/** Detail pages show parent and children, so any account write refreshes cached details. */
const ACCOUNT_RELATIONS = { type: "Account", id: "RELATIONS" } as const;
/** Contact rows show the company name and archived state, so company changes refresh them. */
const LEAD_DUPLICATES = { type: "Lead", id: "DUPLICATES" } as const;
const CONTACT_LIST = { type: "Contact", id: "LIST" } as const;
const CONTACT_RELATIONS = { type: "Contact", id: "RELATIONS" } as const;
/** Deal cards show the company name and its archived label. */
const DEALS = { type: "Deal" } as const;
const TAG_OPTIONS = { type: "Tag", id: "OPTIONS" } as const;

export const accountsApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    exportAccountsCount: builder.query<ExportCount, ExportCountParams<ListAccountsParams>>({
      query: exportCountQuery<ListAccountsParams>("/accounts/export/count"),
      providesTags: [{ type: "Account", id: "LIST" }],
      keepUnusedDataFor: 0,
    }),
    exportAccounts: builder.mutation<ExportedFile, ExportParams<ListAccountsParams>>({
      query: exportFileQuery<ListAccountsParams>("/accounts/export"),
      invalidatesTags: ["AuditLog"],
    }),
    listAccounts: builder.query<
      Paginated<AccountSummary>,
      ListAccountsParams | void
    >({
      query: (params) => ({ url: "/accounts", params: params ?? undefined }),
      providesTags: (result) => [
        ACCOUNT_LIST,
        ...(result?.items.map(({ id }) => ({ type: "Account" as const, id })) ??
          []),
      ],
    }),
    getAccount: builder.query<AccountDetail, string>({
      query: (id) => `/accounts/${id}`,
      providesTags: (_result, _error, id) => [
        { type: "Account", id },
        ACCOUNT_RELATIONS,
      ],
    }),
    checkAccountDuplicates: builder.query<
      AccountDuplicates,
      CheckAccountDuplicatesParams
    >({
      query: (params) => ({ url: "/accounts/duplicates", params }),
      providesTags: [ACCOUNT_DUPLICATES],
    }),
    listAccountOptions: builder.query<
      Paginated<AccountOption>,
      ListAccountOptionsParams | void
    >({
      query: (params) => ({
        url: "/accounts/options",
        params: params ?? undefined,
      }),
      providesTags: [ACCOUNT_OPTIONS],
    }),
    createAccount: builder.mutation<AccountDetail, CreateAccountRequest>({
      query: (body) => ({ url: "/accounts", method: "POST", body }),
      invalidatesTags: [
        ACCOUNT_LIST,
        ACCOUNT_OPTIONS,
        ACCOUNT_DUPLICATES,
        LEAD_DUPLICATES,
        ACCOUNT_RELATIONS,
        TAG_OPTIONS,
      ],
    }),
    updateAccount: builder.mutation<
      AccountDetail,
      { id: string } & UpdateAccountRequest
    >({
      query: ({ id, ...body }) => ({
        url: `/accounts/${id}`,
        method: "PATCH",
        body,
      }),
      invalidatesTags: (_result, _error, { id }) => [
        { type: "Account", id },
        ACCOUNT_LIST,
        ACCOUNT_OPTIONS,
        ACCOUNT_DUPLICATES,
        LEAD_DUPLICATES,
        ACCOUNT_RELATIONS,
        CONTACT_LIST,
        CONTACT_RELATIONS,
        TAG_OPTIONS,
        DEALS,
      ],
    }),
    archiveAccount: builder.mutation<AccountDetail, string>({
      query: (id) => ({
        url: `/accounts/${id}/archive`,
        method: "POST",
        body: {},
      }),
      invalidatesTags: (_result, _error, id) => [
        { type: "Account", id },
        ACCOUNT_LIST,
        ACCOUNT_OPTIONS,
        ACCOUNT_DUPLICATES,
        LEAD_DUPLICATES,
        ACCOUNT_RELATIONS,
        CONTACT_LIST,
        CONTACT_RELATIONS,
        DEALS,
        "FollowUp",
        "Attachment",
      ],
    }),
    unarchiveAccount: builder.mutation<AccountDetail, string>({
      query: (id) => ({
        url: `/accounts/${id}/unarchive`,
        method: "POST",
        body: {},
      }),
      invalidatesTags: (_result, _error, id) => [
        { type: "Account", id },
        ACCOUNT_LIST,
        ACCOUNT_OPTIONS,
        ACCOUNT_DUPLICATES,
        LEAD_DUPLICATES,
        ACCOUNT_RELATIONS,
        CONTACT_LIST,
        CONTACT_RELATIONS,
        DEALS,
        "FollowUp",
        "Attachment",
      ],
    }),
  }),
});

export const {
  useListAccountsQuery,
  useGetAccountQuery,
  useCheckAccountDuplicatesQuery,
  useListAccountOptionsQuery,
  useCreateAccountMutation,
  useUpdateAccountMutation,
  useArchiveAccountMutation,
  useUnarchiveAccountMutation,
} = accountsApi;
