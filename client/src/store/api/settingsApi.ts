import { baseApi } from "@/store/api/baseApi";
import type {
  CurrencyOptions,
  CurrencySettings,
  FollowUpPlanSettings,
} from "@/types";

const CURRENCY = { type: "Setting", id: "CURRENCY" } as const;
const FOLLOW_UP_PLAN = { type: "Setting", id: "FOLLOW_UP_PLAN" } as const;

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
} = settingsApi;
