import { baseApi } from "@/store/api/baseApi";
import type { CurrencyOptions, CurrencySettings } from "@/types";

const CURRENCY = { type: "Setting", id: "CURRENCY" } as const;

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
  }),
});

export const {
  useListCurrencyOptionsQuery,
  useGetCurrencySettingsQuery,
  useAddCurrencyMutation,
  useMakeDefaultCurrencyMutation,
  useTurnOffCurrencyMutation,
} = settingsApi;
