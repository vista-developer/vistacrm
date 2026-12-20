import { fileResponseHandler } from "@/lib/file-response";
import { UPLOAD_PROGRESS_HEADER } from "@/lib/upload-fetch";
import { baseApi } from "@/store/api/baseApi";
import type {
  BrandImageItem,
  BrandImageUploadKind,
  ListBrandImagesParams,
  Paginated,
} from "@/types";

const LIST = { type: "BrandImage", id: "LIST" } as const;
const one = (id: string) => ({ type: "BrandImage" as const, id });

export const brandImagesApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    /** Needs QUOTATIONS configure. Newest first; the company logo is never listed. */
    listBrandImages: builder.query<
      Paginated<BrandImageItem>,
      ListBrandImagesParams
    >({
      query: (params) => ({ url: "/brand-images", params }),
      providesTags: (result) => [
        LIST,
        ...(result?.items.map(({ id }) => one(id)) ?? []),
      ],
    }),
    /**
     * The image as an object URL. Images never change, so it stays cached for a while; the URL
     * is revoked when the cache entry goes, not by the component.
     */
    brandImageContent: builder.query<string, string>({
      query: (id) => ({
        url: `/brand-images/${id}/content`,
        method: "GET",
        responseHandler: fileResponseHandler,
        cache: "no-store",
      }),
      providesTags: (_result, _error, id) => [one(id)],
      keepUnusedDataFor: 300,
      async onCacheEntryAdded(_id, { cacheDataLoaded, cacheEntryRemoved }) {
        let url: string | undefined;
        try {
          url = (await cacheDataLoaded).data;
        } catch {
          // The request failed; there is no URL to revoke.
        }
        await cacheEntryRemoved;
        if (url) URL.revokeObjectURL(url);
      },
    }),
    /**
     * The body is a FormData with one part, "file"; the kind is in the query. Start it with
     * `initiate(arg, { track: false })`: a File is not serializable. `progressKey` comes from
     * `registerUploadProgress`.
     */
    uploadBrandImage: builder.mutation<
      BrandImageItem,
      { kind: BrandImageUploadKind; file: File; progressKey?: string }
    >({
      query: ({ kind, file, progressKey }) => {
        const body = new FormData();
        body.append("file", file);
        return {
          url: "/brand-images",
          method: "POST",
          params: { kind },
          body,
          headers: progressKey
            ? { [UPLOAD_PROGRESS_HEADER]: progressKey }
            : undefined,
        };
      },
      invalidatesTags: (_result, error) => (error ? [] : [LIST]),
    }),
    deleteBrandImage: builder.mutation<{ id: string }, string>({
      query: (id) => ({
        url: `/brand-images/${id}`,
        method: "DELETE",
        body: {},
      }),
      invalidatesTags: (_result, error, id) => (error ? [] : [one(id), LIST]),
    }),
  }),
});

export const {
  useListBrandImagesQuery,
  useBrandImageContentQuery,
  useDeleteBrandImageMutation,
} = brandImagesApi;
