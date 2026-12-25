import { fileResponseHandler } from "@/lib/file-response";
import { UPLOAD_PROGRESS_HEADER } from "@/lib/upload-fetch";
import { baseApi } from "@/store/api/baseApi";
import type {
  AssigneeOption,
  CreateTeamRequest,
  CreateUserRequest,
  CreateUserResponse,
  ListAssigneeOptionsParams,
  ListTeamsParams,
  ListOwnerOptionsParams,
  ListUserOptionsParams,
  ListUsersParams,
  MyProfile,
  UpdateMyProfileRequest,
  OwnerOption,
  Paginated,
  PasswordResetLinkResult,
  RoleOption,
  TeamDetail,
  TeamSummary,
  UpdateTeamRequest,
  UpdateUserAssignmentRequest,
  UpdateUserRequest,
  UserDetail,
  UserOption,
  UserSummary,
} from "@/types";

const USER_LIST = { type: "User", id: "LIST" } as const;
const USER_OPTIONS = { type: "User", id: "OPTIONS" } as const;
const OWNER_OPTIONS = { type: "User", id: "OWNER_OPTIONS" } as const;
const ROLE_LIST = { type: "Role", id: "LIST" } as const;
const TEAM_LIST = { type: "Team", id: "LIST" } as const;
const ME = { type: "User", id: "ME" } as const;
const PROFILE = { type: "User", id: "PROFILE" } as const;

/** Lists and pages that show a person's picture next to a record. */
const AVATAR_SEEN_IN = [
  "Lead",
  "Account",
  "Contact",
  "Deal",
  "FollowUp",
  "Activity",
  "ServiceCycle",
  "ClientService",
] as const;

const avatarChanged = (id: string) => [
  ME,
  PROFILE,
  { type: "User" as const, id },
  USER_LIST,
  USER_OPTIONS,
  OWNER_OPTIONS,
  TEAM_LIST,
  ...AVATAR_SEEN_IN,
];

function pictureBody(file: File): FormData {
  const body = new FormData();
  body.append("file", file);
  return body;
}

function progressHeaders(progressKey?: string) {
  return progressKey ? { [UPLOAD_PROGRESS_HEADER]: progressKey } : undefined;
}

export const usersApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    listUsers: builder.query<Paginated<UserSummary>, ListUsersParams | void>({
      query: (params) => ({ url: "/users", params: params ?? undefined }),
      providesTags: (result) => [
        USER_LIST,
        ...(result?.items.map(({ id }) => ({ type: "User" as const, id })) ??
          []),
      ],
    }),
    getMyProfile: builder.query<MyProfile, void>({
      query: () => "/profile",
      providesTags: [PROFILE],
    }),
    updateMyProfile: builder.mutation<MyProfile, UpdateMyProfileRequest>({
      query: (body) => ({ url: "/profile", method: "PATCH", body }),
      invalidatesTags: (result, error, arg) =>
        error
          ? []
          : [
              PROFILE,
              ...(result ? [{ type: "User" as const, id: result.id }] : []),
              ...(arg.name !== undefined ? [ME, USER_LIST, OWNER_OPTIONS] : []),
            ],
    }),
    /** Start with `initiate(arg, { track: false })`: a File is not serializable. */
    uploadMyAvatar: builder.mutation<
      MyProfile,
      { userId: string; file: File; progressKey?: string }
    >({
      query: ({ file, progressKey }) => ({
        url: "/profile/avatar",
        method: "POST",
        body: pictureBody(file),
        headers: progressHeaders(progressKey),
      }),
      invalidatesTags: (_result, error, { userId }) =>
        error ? [] : avatarChanged(userId),
    }),
    removeMyAvatar: builder.mutation<MyProfile, { userId: string }>({
      query: () => ({ url: "/profile/avatar", method: "DELETE", body: {} }),
      invalidatesTags: (_result, error, { userId }) =>
        error ? [] : avatarChanged(userId),
    }),
    uploadUserAvatar: builder.mutation<
      UserDetail,
      { id: string; file: File; progressKey?: string }
    >({
      query: ({ id, file, progressKey }) => ({
        url: `/users/${id}/avatar`,
        method: "POST",
        body: pictureBody(file),
        headers: progressHeaders(progressKey),
      }),
      invalidatesTags: (_result, error, { id }) =>
        error ? [] : avatarChanged(id),
    }),
    removeUserAvatar: builder.mutation<UserDetail, string>({
      query: (id) => ({
        url: `/users/${id}/avatar`,
        method: "DELETE",
        body: {},
      }),
      invalidatesTags: (_result, error, id) => (error ? [] : avatarChanged(id)),
    }),
    /**
     * A picture as an object URL. The id changes with every upload, so the content never changes
     * and stays cached; the URL is revoked when the cache entry goes.
     */
    userAvatarContent: builder.query<string, string>({
      query: (avatarId) => ({
        url: `/user-avatars/${avatarId}/content`,
        method: "GET",
        responseHandler: fileResponseHandler,
      }),
      keepUnusedDataFor: 3600,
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
    getUser: builder.query<UserDetail, string>({
      query: (id) => `/users/${id}`,
      providesTags: (_result, _error, id) => [{ type: "User", id }],
    }),
    listUserOptions: builder.query<
      Paginated<UserOption>,
      ListUserOptionsParams | void
    >({
      query: (params) => ({
        url: "/users/options",
        params: params ?? undefined,
      }),
      providesTags: [USER_OPTIONS],
    }),
    listOwnerOptions: builder.query<
      Paginated<OwnerOption>,
      ListOwnerOptionsParams
    >({
      query: (params) => ({ url: "/users/owner-options", params }),
      providesTags: [OWNER_OPTIONS],
    }),
    listAssigneeOptions: builder.query<
      Paginated<AssigneeOption>,
      ListAssigneeOptionsParams
    >({
      query: (params) => ({ url: "/users/assignee-options", params }),
      providesTags: [OWNER_OPTIONS],
    }),
    listRoleOptions: builder.query<Paginated<RoleOption>, void>({
      query: () => "/users/role-options",
      providesTags: [{ type: "Role", id: "OPTIONS" }],
    }),
    createUser: builder.mutation<CreateUserResponse, CreateUserRequest>({
      query: (body) => ({ url: "/users", method: "POST", body }),
      invalidatesTags: [
        USER_LIST,
        USER_OPTIONS,
        OWNER_OPTIONS,
        ROLE_LIST,
        TEAM_LIST,
      ],
    }),
    updateUser: builder.mutation<
      UserDetail,
      { id: string } & UpdateUserRequest
    >({
      query: ({ id, ...body }) => ({
        url: `/users/${id}`,
        method: "PATCH",
        body,
      }),
      invalidatesTags: (_result, _error, { id }) => [
        { type: "User", id },
        USER_LIST,
        USER_OPTIONS,
        OWNER_OPTIONS,
        TEAM_LIST,
        ME,
        PROFILE,
      ],
    }),
    updateUserAssignment: builder.mutation<
      UserDetail,
      { id: string } & UpdateUserAssignmentRequest
    >({
      query: ({ id, ...body }) => ({
        url: `/users/${id}/assignment`,
        method: "PATCH",
        body,
      }),
      invalidatesTags: (_result, _error, { id }) => [
        { type: "User", id },
        USER_LIST,
        ROLE_LIST,
        TEAM_LIST,
        OWNER_OPTIONS,
        ME,
      ],
    }),
    deactivateUser: builder.mutation<UserDetail, string>({
      query: (id) => ({
        url: `/users/${id}/deactivate`,
        method: "POST",
        body: {},
      }),
      invalidatesTags: (_result, _error, id) => [
        { type: "User", id },
        USER_LIST,
        USER_OPTIONS,
        OWNER_OPTIONS,
        // Follow-ups show "(inactive)" next to a person.
        "FollowUp",
        TEAM_LIST,
      ],
    }),
    reactivateUser: builder.mutation<UserDetail, string>({
      query: (id) => ({
        url: `/users/${id}/reactivate`,
        method: "POST",
        body: {},
      }),
      invalidatesTags: (_result, _error, id) => [
        { type: "User", id },
        USER_LIST,
        USER_OPTIONS,
        OWNER_OPTIONS,
        // Follow-ups show "(inactive)" next to a person.
        "FollowUp",
        TEAM_LIST,
      ],
    }),
    resendInvite: builder.mutation<{ inviteEmailSent: boolean }, string>({
      query: (id) => ({ url: `/users/${id}/invite`, method: "POST", body: {} }),
    }),
    sendPasswordResetLink: builder.mutation<PasswordResetLinkResult, string>({
      query: (id) => ({
        url: `/users/${id}/password-reset-link`,
        method: "POST",
        body: {},
      }),
      // Nothing visible changes on the person.
      invalidatesTags: [],
    }),
    setUserPassword: builder.mutation<
      UserDetail,
      { id: string; newPassword: string }
    >({
      query: ({ id, newPassword }) => ({
        url: `/users/${id}/password`,
        method: "POST",
        body: { newPassword },
      }),
      // An invited person becomes Active.
      invalidatesTags: (_result, error, { id }) =>
        error ? [] : [{ type: "User", id }, USER_LIST, USER_OPTIONS, OWNER_OPTIONS],
    }),
    listTeams: builder.query<Paginated<TeamSummary>, ListTeamsParams | void>({
      query: (params) => ({ url: "/teams", params: params ?? undefined }),
      providesTags: (result) => [
        TEAM_LIST,
        ...(result?.items.map(({ id }) => ({ type: "Team" as const, id })) ??
          []),
      ],
    }),
    getTeam: builder.query<TeamDetail, string>({
      query: (id) => `/teams/${id}`,
      providesTags: (_result, _error, id) => [{ type: "Team", id }],
    }),
    createTeam: builder.mutation<TeamDetail, CreateTeamRequest>({
      query: (body) => ({ url: "/teams", method: "POST", body }),
      invalidatesTags: [TEAM_LIST, USER_LIST, OWNER_OPTIONS, ME],
    }),
    updateTeam: builder.mutation<
      TeamDetail,
      { id: string } & UpdateTeamRequest
    >({
      query: ({ id, ...body }) => ({
        url: `/teams/${id}`,
        method: "PATCH",
        body,
      }),
      invalidatesTags: (_result, _error, { id }) => [
        { type: "Team", id },
        TEAM_LIST,
        USER_LIST,
        OWNER_OPTIONS,
        ME,
      ],
    }),
    setTeamMembers: builder.mutation<
      TeamDetail,
      { id: string; userIds: string[] }
    >({
      query: ({ id, userIds }) => ({
        url: `/teams/${id}/members`,
        method: "PUT",
        body: { userIds },
      }),
      invalidatesTags: (_result, _error, { id }) => [
        { type: "Team", id },
        TEAM_LIST,
        USER_LIST,
        OWNER_OPTIONS,
        ME,
      ],
    }),
    deleteTeam: builder.mutation<{ id: string }, string>({
      query: (id) => ({ url: `/teams/${id}`, method: "DELETE" }),
      invalidatesTags: (_result, _error, id) => [
        { type: "Team", id },
        TEAM_LIST,
        USER_LIST,
        OWNER_OPTIONS,
        ME,
      ],
    }),
  }),
});

export const {
  useGetMyProfileQuery,
  useUpdateMyProfileMutation,
  useUploadMyAvatarMutation,
  useRemoveMyAvatarMutation,
  useUploadUserAvatarMutation,
  useRemoveUserAvatarMutation,
  useUserAvatarContentQuery,
  useListUsersQuery,
  useGetUserQuery,
  useListUserOptionsQuery,
  useListOwnerOptionsQuery,
  useListAssigneeOptionsQuery,
  useListRoleOptionsQuery,
  useCreateUserMutation,
  useUpdateUserMutation,
  useUpdateUserAssignmentMutation,
  useDeactivateUserMutation,
  useReactivateUserMutation,
  useResendInviteMutation,
  useSendPasswordResetLinkMutation,
  useSetUserPasswordMutation,
  useListTeamsQuery,
  useGetTeamQuery,
  useLazyGetTeamQuery,
  useCreateTeamMutation,
  useUpdateTeamMutation,
  useSetTeamMembersMutation,
  useDeleteTeamMutation,
} = usersApi;
