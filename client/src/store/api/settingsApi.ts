import { fileResponseHandler } from "@/lib/file-response";
import { UPLOAD_PROGRESS_HEADER } from "@/lib/upload-fetch";
import { baseApi } from "@/store/api/baseApi";
import type {
  CompanySettings,
  CurrencyOptions,
  CurrencySettings,
  FollowUpPlanSettings,
  SaveCompanySettingsRequest,
} from "@/types";

const CURRENCY = { type: "Setting", id: "CURRENCY" } as const;
const FOLLOW_UP_PLAN = { type: "Setting", id: "FOLLOW_UP_PLAN" } as const;
const COMPANY = { type: "Setting", id: "COMPANY" } as const;
/** The VAT tag refreshes the catalog options and the deal and quotation forms that show the rate. */
const VAT = { type: "Setting", id: "VAT" } as const;
const LOGO = { type: "Setting", id: "LOGO" } as const;

export const settingsApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    /** The active codes and the default. Needs only DEALS view: forms use it. */
    listCurrencyOptions: builder.query<CurrencyOptions, void>({
      query: () => "/settings/currencies/options",
      providesTags: [CURRENCY],
    }),
    /** Needs SETTINGS configure. */
    getCurrencySettings: builder.query<CurrencySettings, void>({
      query: () => "/settings/currencies",
      providesTags: [CURRENCY],
    }),
    addCurrency: builder.mutation<CurrencySettings, string>({
      query: (code) => ({
        url: "/settings/currencies",
        method: "POST",
        body: { code },
      }),
      invalidatesTags: [CURRENCY],
    }),
    makeDefaultCurrency: builder.mutation<CurrencySettings, string>({
      query: (code) => ({
        url: "/settings/currencies/default",
        method: "PUT",
        body: { code },
      }),
      invalidatesTags: [CURRENCY],
    }),
    turnOffCurrency: builder.mutation<CurrencySettings, string>({
      query: (code) => ({
        url: `/settings/currencies/${code}`,
        method: "DELETE",
      }),
      invalidatesTags: [CURRENCY],
    }),
    /** Needs SETTINGS configure. */
    getFollowUpPlan: builder.query<FollowUpPlanSettings, void>({
      query: () => "/settings/follow-ups",
      providesTags: [FOLLOW_UP_PLAN],
    }),
    saveFollowUpPlan: builder.mutation<
      FollowUpPlanSettings,
      FollowUpPlanSettings
    >({
      query: (body) => ({ url: "/settings/follow-ups", method: "PUT", body }),
      // Only on success: after a 409 the admin's edits stay on screen until they press Reload.
      // A lead's "Start follow-up plan" depends on the plan being on, so the cards refresh too.
      invalidatesTags: (_result, error) =>
        error ? [] : [FOLLOW_UP_PLAN, "FollowUp"],
    }),
    /** Needs SETTINGS configure. */
    getCompanySettings: builder.query<CompanySettings, void>({
      query: () => "/settings/company",
      providesTags: [COMPANY],
    }),
    saveCompanySettings: builder.mutation<
      CompanySettings,
      SaveCompanySettingsRequest
    >({
      query: (body) => ({ url: "/settings/company", method: "PUT", body }),
      // Only on success: after a 409 the edits stay on screen until the admin presses Reload.
      invalidatesTags: (_result, error) =>
        error ? [] : [COMPANY, VAT, { type: "Setting", id: "LEGAL" }],
    }),
    /**
     * The body is a FormData with one part, "file". Start it with
     * `initiate(arg, { track: false })`: a File is not serializable. `progressKey` comes from
     * `registerUploadProgress`.
     */
    uploadCompanyLogo: builder.mutation<
      CompanySettings,
      { file: File; progressKey?: string }
    >({
      query: ({ file, progressKey }) => {
        const body = new FormData();
        body.append("file", file);
        return {
          url: "/settings/company/logo",
          method: "PUT",
          body,
          headers: progressKey
            ? { [UPLOAD_PROGRESS_HEADER]: progressKey }
            : undefined,
        };
      },
      invalidatesTags: (_result, error) => (error ? [] : [COMPANY, LOGO]),
    }),
    removeCompanyLogo: builder.mutation<CompanySettings, void>({
      query: () => ({
        url: "/settings/company/logo",
        method: "DELETE",
        body: {},
      }),
      invalidatesTags: (_result, error) => (error ? [] : [COMPANY, LOGO]),
    }),
    /**
     * The logo as an object URL. `uploadedAt` is only the cache key, so a replaced logo is
     * fetched again; the component revokes the URL when it changes or goes away.
     */
    companyLogo: builder.query<string, string>({
      query: () => ({
        url: "/settings/company/logo",
        method: "GET",
        responseHandler: fileResponseHandler,
        cache: "no-store",
      }),
      providesTags: [LOGO],
      keepUnusedDataFor: 0,
    }),
  }),
});

export const {
  useListCurrencyOptionsQuery,
  useGetCurrencySettingsQuery,
  useAddCurrencyMutation,
  useMakeDefaultCurrencyMutation,
  useTurnOffCurrencyMutation,
  useGetFollowUpPlanQuery,
  useSaveFollowUpPlanMutation,
  useGetCompanySettingsQuery,
  useSaveCompanySettingsMutation,
  useRemoveCompanyLogoMutation,
  useCompanyLogoQuery,
} = settingsApi;
