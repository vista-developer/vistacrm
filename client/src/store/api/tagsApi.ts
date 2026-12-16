import { baseApi } from "@/store/api/baseApi";
import type {
  CreateTagRequest,
  ListTagOptionsParams,
  ListTagsParams,
  ManagedTag,
  Paginated,
  TagOption,
  UpdateTagRequest,
} from "@/types";

const TAG_LIST = { type: "Tag", id: "LIST" } as const;
/** Records show tag names and colours, so a rename, merge or delete refreshes every cached record. */
const ACCOUNTS = { type: "Account" } as const;
const CONTACTS = { type: "Contact" } as const;
const LEADS = { type: "Lead" } as const;
const DEALS = { type: "Deal" } as const;

export const tagsApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    listTagOptions: builder.query<
      Paginated<TagOption>,
      ListTagOptionsParams | void
    >({
      query: (params) => ({
        url: "/tags/options",
        params: params ?? undefined,
      }),
      providesTags: [{ type: "Tag", id: "OPTIONS" }],
    }),
    /** Settings list with usage counts. Use `refetchOnMountOrArgChange`: tagging a record elsewhere changes them. */
    listTags: builder.query<Paginated<ManagedTag>, ListTagsParams | void>({
      query: (params) => ({ url: "/tags", params: params ?? undefined }),
      providesTags: (result) => [
        TAG_LIST,
        ...(result?.items.map(({ id }) => ({ type: "Tag" as const, id })) ??
          []),
      ],
    }),
    createTag: builder.mutation<ManagedTag, CreateTagRequest>({
      query: (body) => ({ url: "/tags", method: "POST", body }),
      invalidatesTags: [{ type: "Tag" }],
    }),
    updateTag: builder.mutation<ManagedTag, { id: string } & UpdateTagRequest>({
      query: ({ id, ...body }) => ({
        url: `/tags/${id}`,
        method: "PATCH",
        body,
      }),
      invalidatesTags: [{ type: "Tag" }, ACCOUNTS, CONTACTS, LEADS, DEALS],
    }),
    mergeTag: builder.mutation<ManagedTag, { id: string; targetId: string }>({
      query: ({ id, targetId }) => ({
        url: `/tags/${id}/merge`,
        method: "POST",
        body: { targetId },
      }),
      invalidatesTags: [{ type: "Tag" }, ACCOUNTS, CONTACTS, LEADS, DEALS],
    }),
    deleteTag: builder.mutation<{ id: string }, string>({
      query: (id) => ({ url: `/tags/${id}`, method: "DELETE" }),
      invalidatesTags: [{ type: "Tag" }, ACCOUNTS, CONTACTS, LEADS, DEALS],
    }),
  }),
});

export const {
  useListTagOptionsQuery,
  useListTagsQuery,
  useCreateTagMutation,
  useUpdateTagMutation,
  useMergeTagMutation,
  useDeleteTagMutation,
} = tagsApi;
