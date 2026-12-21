import { clearListReturnUrls } from "@/lib/list-return";
import {
  createApi,
  fetchBaseQuery,
  type BaseQueryFn,
  type FetchArgs,
  type FetchBaseQueryError,
  type FetchBaseQueryMeta,
} from "@reduxjs/toolkit/query/react";
import { AUTH_PATHS, getApiBaseUrl, TAG_TYPES } from "@/lib/constants";
import { uploadAwareFetch } from "@/lib/upload-fetch";
import { signedOut, tokenReceived } from "@/store/slices/authSlice";
import type { RootState } from "@/store";
import type { ApiError, RefreshResponse } from "@/types";

type RequestArg = string | FetchArgs;
type ApiBaseQuery = BaseQueryFn<RequestArg, unknown, ApiError>;

let rawQuery: ReturnType<typeof fetchBaseQuery> | undefined;

/** `/public/...` is the customer page: no login, no refresh, no redirect, whatever the answer. */
function isPublicRequest(arg: RequestArg): boolean {
  const url = typeof arg === "string" ? arg : arg.url;
  return url.startsWith("/public/");
}

function getRawQuery() {
  rawQuery ??= fetchBaseQuery({
    baseUrl: getApiBaseUrl(),
    credentials: "include",
    fetchFn: uploadAwareFetch,
    prepareHeaders: (headers, { getState, arg }) => {
      // The public pages never send a staff login, even in a browser that has one.
      if (isPublicRequest(arg)) return headers;
      const token = (getState() as RootState).auth.accessToken;
      if (token) headers.set("Authorization", `Bearer ${token}`);
      return headers;
    },
  });
  return rawQuery;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function toApiError(
  error: FetchBaseQueryError,
  meta: FetchBaseQueryMeta | undefined,
): ApiError {
  const status =
    typeof error.status === "number"
      ? error.status
      : error.status === "PARSING_ERROR"
        ? error.originalStatus
        : 0;
  const body = "data" in error ? error.data : undefined;
  let message =
    status === 0
      ? "Could not reach the server. Check your connection and try again."
      : "Something went wrong";
  let fieldErrors: Record<string, string[]> | undefined;
  if (isRecord(body)) {
    if (typeof body.error === "string") message = body.error;
    if (isRecord(body.fieldErrors)) {
      fieldErrors = body.fieldErrors as Record<string, string[]>;
    }
  }
  const apiError: ApiError = { status, message, fieldErrors };
  if (status === 429) {
    const header = meta?.response?.headers.get("Retry-After");
    const seconds = header ? Number(header) : NaN;
    if (Number.isFinite(seconds) && seconds > 0) {
      apiError.retryAfterSeconds = Math.ceil(seconds);
    }
  }
  return apiError;
}

/** Runs one request and unwraps the `{ success, data }` envelope. */
const unwrappedQuery: ApiBaseQuery = async (arg, api, extra) => {
  const result = await getRawQuery()(arg, api, extra);
  if (result.error) return { error: toApiError(result.error, result.meta) };
  const body = result.data;
  if (isRecord(body) && body.success === true) {
    return { data: body.data, meta: result.meta };
  }
  return {
    error: {
      status: 500,
      message: "Unexpected response from the server",
    },
  };
};

type RefreshOutcome = "ok" | "unauthorized" | "failed";
let refreshInFlight: Promise<RefreshOutcome> | null = null;

/** Single-flight refresh shared by every request that hits a 401. */
function refreshOnce(
  ...[, api, extra]: Parameters<ApiBaseQuery>
): Promise<RefreshOutcome> {
  refreshInFlight ??= (async (): Promise<RefreshOutcome> => {
    const result = await unwrappedQuery(
      { url: AUTH_PATHS.refresh, method: "POST", body: {} },
      api,
      extra,
    );
    if (result.error) {
      return result.error.status === 401 ? "unauthorized" : "failed";
    }
    api.dispatch(tokenReceived(result.data as RefreshResponse));
    return "ok";
  })().finally(() => {
    refreshInFlight = null;
  });
  return refreshInFlight;
}

const NO_REAUTH_PATHS: string[] = [
  AUTH_PATHS.login,
  AUTH_PATHS.refresh,
  AUTH_PATHS.logout,
  AUTH_PATHS.forgotPassword,
  AUTH_PATHS.resetPassword,
];

function requestUrl(arg: RequestArg): string {
  return typeof arg === "string" ? arg : arg.url;
}

const baseQueryWithReauth: ApiBaseQuery = async (arg, api, extra) => {
  if (isPublicRequest(arg)) return unwrappedQuery(arg, api, extra);
  const result = await runWithReauth(arg, api, extra);
  // A 403 usually means permissions changed; refresh them so the UI catches up.
  if (result.error?.status === 403 && requestUrl(arg) !== "/auth/me") {
    api.dispatch(baseApi.util.invalidateTags([{ type: "User", id: "ME" }]));
  }
  return result;
};

const runWithReauth: ApiBaseQuery = async (arg, api, extra) => {
  const hadToken = (api.getState() as RootState).auth.accessToken !== null;
  const first = await unwrappedQuery(arg, api, extra);
  if (
    first.error?.status !== 401 ||
    NO_REAUTH_PATHS.includes(requestUrl(arg))
  ) {
    return first;
  }

  const outcome = await refreshOnce(arg, api, extra);
  if (outcome === "failed") return first;

  // On "unauthorized" another tab may already have rotated the cookies, so retry once anyway.
  const retry = await unwrappedQuery(arg, api, extra);
  if (retry.error?.status === 401 && outcome === "unauthorized") {
    api.dispatch(signedOut());
    clearListReturnUrls();
    if (hadToken) {
      api.dispatch(baseApi.util.resetApiState());
    }
  }
  return retry;
};

export const baseApi = createApi({
  reducerPath: "api",
  baseQuery: baseQueryWithReauth,
  tagTypes: TAG_TYPES,
  endpoints: () => ({}),
});
