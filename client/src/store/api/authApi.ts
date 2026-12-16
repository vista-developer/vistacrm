import { baseApi } from "@/store/api/baseApi";
import { clearListReturnUrls } from "@/lib/list-return";
import {
  signOutRequested,
  signedOut,
  tokenReceived,
} from "@/store/slices/authSlice";
import { AUTH_PATHS } from "@/lib/constants";
import type {
  ForgotPasswordRequest,
  LoginResponse,
  MeResponse,
  RefreshResponse,
  ResetPasswordRequest,
} from "@/types";

const ME_TAG = { type: "User", id: "ME" } as const;

export const authApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    login: builder.mutation<LoginResponse, { email: string; password: string }>(
      {
        query: (body) => ({ url: "/auth/login", method: "POST", body }),
        invalidatesTags: [ME_TAG],
        async onQueryStarted(_arg, { dispatch, queryFulfilled }) {
          try {
            const { data } = await queryFulfilled;
            dispatch(
              tokenReceived({
                accessToken: data.accessToken,
                accessTokenExpiresAt: data.accessTokenExpiresAt,
              }),
            );
            dispatch(authApi.util.upsertQueryData("getMe", undefined, data.me));
          } catch (error) {
            // Surfaced to the form through the mutation result; no state to roll back.
            void error;
          }
        },
      },
    ),
    refresh: builder.mutation<RefreshResponse, void>({
      query: () => ({ url: "/auth/refresh", method: "POST", body: {} }),
      async onQueryStarted(_arg, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          dispatch(tokenReceived(data));
        } catch (error) {
          // The caller handles the failure through the mutation result.
          void error;
        }
      },
    }),
    logout: builder.mutation<null, void>({
      query: () => ({ url: "/auth/logout", method: "POST", body: {} }),
      // No invalidatesTags: resetApiState below supersedes it and would race a refetch.
      async onQueryStarted(_arg, { dispatch, queryFulfilled }) {
        dispatch(signOutRequested());
        try {
          await queryFulfilled;
        } catch (error) {
          // Sign out locally even if the request failed.
          void error;
        }
        dispatch(signedOut());
        clearListReturnUrls();
        dispatch(baseApi.util.resetApiState());
      },
    }),
    getMe: builder.query<MeResponse, void>({
      query: () => "/auth/me",
      providesTags: [ME_TAG],
    }),
    changePassword: builder.mutation<
      RefreshResponse,
      { currentPassword: string; newPassword: string }
    >({
      query: (body) => ({ url: "/auth/password", method: "PATCH", body }),
      invalidatesTags: [ME_TAG],
      async onQueryStarted(_arg, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          dispatch(tokenReceived(data));
        } catch (error) {
          // Surfaced to the form through the mutation result.
          void error;
        }
      },
    }),
    forgotPassword: builder.mutation<null, ForgotPasswordRequest>({
      query: (body) => ({
        url: AUTH_PATHS.forgotPassword,
        method: "POST",
        body,
      }),
      // No cached server data changes.
      invalidatesTags: [],
    }),
    resetPassword: builder.mutation<null, ResetPasswordRequest>({
      query: (body) => ({
        url: AUTH_PATHS.resetPassword,
        method: "POST",
        body,
      }),
      invalidatesTags: [ME_TAG],
    }),
  }),
});

export const {
  useForgotPasswordMutation,
  useResetPasswordMutation,
  useLoginMutation,
  useLogoutMutation,
  useGetMeQuery,
  useLazyGetMeQuery,
  useChangePasswordMutation,
} = authApi;
