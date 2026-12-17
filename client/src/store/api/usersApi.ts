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
  OwnerOption,
  Paginated,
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
  useListTeamsQuery,
  useGetTeamQuery,
  useLazyGetTeamQuery,
  useCreateTeamMutation,
  useUpdateTeamMutation,
  useSetTeamMembersMutation,
  useDeleteTeamMutation,
} = usersApi;
