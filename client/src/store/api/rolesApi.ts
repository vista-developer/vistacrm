import { baseApi } from "@/store/api/baseApi";
import type {
  ListRolesParams,
  Paginated,
  RoleDetail,
  RoleSummary,
  SaveRoleRequest,
} from "@/types";

/** A role change alters who can own records, so assignee and owner options refresh. */
const OWNER_OPTIONS = { type: "User", id: "OWNER_OPTIONS" } as const;

export const rolesApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    listRoles: builder.query<Paginated<RoleSummary>, ListRolesParams | void>({
      query: (params) => ({ url: "/roles", params: params ?? undefined }),
      providesTags: (result) => [
        { type: "Role", id: "LIST" },
        ...(result?.items.map(({ id }) => ({ type: "Role" as const, id })) ??
          []),
      ],
    }),
    getRole: builder.query<RoleDetail, string>({
      query: (id) => `/roles/${id}`,
      providesTags: (_result, _error, id) => [{ type: "Role", id }],
    }),
    createRole: builder.mutation<RoleDetail, SaveRoleRequest>({
      query: (body) => ({ url: "/roles", method: "POST", body }),
      invalidatesTags: [
        { type: "Role", id: "LIST" },
        { type: "Role", id: "OPTIONS" },
        OWNER_OPTIONS,
      ],
    }),
    updateRole: builder.mutation<RoleDetail, { id: string } & SaveRoleRequest>({
      query: ({ id, ...body }) => ({
        url: `/roles/${id}`,
        method: "PUT",
        body,
      }),
      invalidatesTags: (_result, _error, { id }) => [
        { type: "Role", id },
        { type: "Role", id: "LIST" },
        { type: "Role", id: "OPTIONS" },
        { type: "User", id: "LIST" },
        { type: "User", id: "ME" },
        OWNER_OPTIONS,
      ],
    }),
    deleteRole: builder.mutation<{ id: string }, string>({
      query: (id) => ({ url: `/roles/${id}`, method: "DELETE" }),
      invalidatesTags: (_result, _error, id) => [
        { type: "Role", id },
        { type: "Role", id: "LIST" },
        { type: "Role", id: "OPTIONS" },
        OWNER_OPTIONS,
      ],
    }),
    makeDefaultRole: builder.mutation<RoleDetail, string>({
      query: (id) => ({
        url: `/roles/${id}/default`,
        method: "POST",
        body: {},
      }),
      invalidatesTags: (_result, _error, id) => [
        { type: "Role", id },
        { type: "Role", id: "LIST" },
        { type: "Role", id: "OPTIONS" },
      ],
    }),
  }),
});

export const {
  useMakeDefaultRoleMutation,
  useListRolesQuery,
  useGetRoleQuery,
  useLazyGetRoleQuery,
  useCreateRoleMutation,
  useUpdateRoleMutation,
  useDeleteRoleMutation,
} = rolesApi;
